//! A pseudo terminal for the provider's official sign-in program. The program
//! sees a real terminal, so it prints its prompts and its sign-in link, while
//! no console window exists anywhere: on Windows the program runs in a
//! ConPTY pseudo console, on Linux behind a pseudo terminal pair.

use std::io::{self, Read};
use std::process::Command;
use std::sync::mpsc::{self, Receiver};
use std::sync::{Arc, Mutex};

/// A wide terminal, so the program never wraps its sign-in link over rows.
pub(crate) const COLUMNS: u16 = 1500;
pub(crate) const ROWS: u16 = 50;

pub(crate) struct Pty {
    inner: imp::Inner,
    output: Receiver<Vec<u8>>,
    reader_end: Arc<Mutex<Option<String>>>,
}

impl Pty {
    /// Start `command` on a new pseudo terminal. The command's own standard
    /// streams, program, arguments, directory and environment are used as set.
    pub(crate) fn spawn(command: Command) -> io::Result<Self> {
        let (inner, mut reader) = imp::spawn(command)?;
        let (sender, output) = mpsc::channel();
        let reader_end = Arc::new(Mutex::new(None));
        let ended = Arc::clone(&reader_end);
        std::thread::spawn(move || {
            let mut buffer = [0_u8; 8192];
            loop {
                match reader.read(&mut buffer) {
                    Ok(0) => {
                        if let Ok(mut end) = ended.lock() {
                            *end = Some("end of output".into());
                        }
                        break;
                    }
                    Err(error) => {
                        if let Ok(mut end) = ended.lock() {
                            *end = Some(format!("read error: {error}"));
                        }
                        break;
                    }
                    Ok(count) => {
                        if sender.send(buffer[..count].to_vec()).is_err() {
                            break;
                        }
                    }
                }
            }
        });
        Ok(Self {
            inner,
            output,
            reader_end,
        })
    }

    /// Why the output stream ended, once it has.
    pub(crate) fn reader_end(&self) -> Option<String> {
        self.reader_end.lock().ok().and_then(|end| end.clone())
    }

    /// Everything the program printed since the last call.
    pub(crate) fn drain(&mut self) -> Vec<u8> {
        let mut bytes = Vec::new();
        while let Ok(chunk) = self.output.try_recv() {
            bytes.extend(chunk);
        }
        bytes
    }

    /// Type bytes to the program, as if on its keyboard.
    pub(crate) fn write(&mut self, bytes: &[u8]) -> io::Result<()> {
        self.inner.write(bytes)
    }

    /// The program's exit code once it has ended. A program ended by a signal
    /// reports -1.
    pub(crate) fn try_wait(&mut self) -> io::Result<Option<i32>> {
        self.inner.try_wait()
    }

    /// End the program and everything it started.
    pub(crate) fn terminate(&mut self) {
        self.inner.terminate();
    }
}

/// Drop terminal control sequences and carriage returns from the program's
/// output, leaving the text a person would read on the screen. A pseudo
/// console paints rows by moving the cursor instead of printing newlines, so a
/// move to another row starts a new line, and a move right leaves a space.
pub(crate) fn strip_terminal_sequences(bytes: &[u8]) -> String {
    let text = String::from_utf8_lossy(bytes);
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    let mut row = 1_u32;
    while let Some(c) = chars.next() {
        match c {
            '\u{1b}' => match chars.next() {
                // CSI: parameters, then one final byte in 0x40..=0x7e.
                Some('[') => {
                    let mut parameters = String::new();
                    let mut last = ' ';
                    for next in chars.by_ref() {
                        if ('\u{40}'..='\u{7e}').contains(&next) {
                            last = next;
                            break;
                        }
                        parameters.push(next);
                    }
                    match last {
                        'H' | 'f' => {
                            let target = parameters
                                .split(';')
                                .next()
                                .and_then(|first| first.parse::<u32>().ok())
                                .unwrap_or(1);
                            if target != row {
                                row = target;
                                out.push('\n');
                            }
                        }
                        'A' | 'B' | 'E' | 'F' | 'd' => out.push('\n'),
                        'C' => out.push(' '),
                        _ => {}
                    }
                }
                // OSC and similar strings end at BEL or ST.
                Some(']' | 'P' | '^' | '_' | 'X') => {
                    while let Some(next) = chars.next() {
                        if next == '\u{7}' {
                            break;
                        }
                        if next == '\u{1b}' {
                            chars.next();
                            break;
                        }
                    }
                }
                // Two-byte sequences such as ESC ( B.
                Some('(' | ')' | '*' | '+' | '#') => {
                    chars.next();
                }
                _ => {}
            },
            '\r' => {}
            '\u{7}' | '\u{8}' => {}
            c => out.push(c),
        }
    }
    out
}

#[cfg(unix)]
mod imp {
    use super::{COLUMNS, ROWS};
    use std::fs::File;
    use std::io::{self, Read, Write};
    use std::os::unix::io::{FromRawFd, RawFd};
    use std::os::unix::process::CommandExt;
    use std::process::{Child, Command, Stdio};

    pub(super) struct Inner {
        child: Child,
        master: File,
    }

    pub(super) fn spawn(mut command: Command) -> io::Result<(Inner, Box<dyn Read + Send>)> {
        let mut master: RawFd = -1;
        let mut slave: RawFd = -1;
        let size = libc::winsize {
            ws_row: ROWS,
            ws_col: COLUMNS,
            ws_xpixel: 0,
            ws_ypixel: 0,
        };
        // SAFETY: both descriptors are written by openpty on success, and the
        // name and termios arguments are allowed to be null.
        let opened = unsafe {
            libc::openpty(
                &mut master,
                &mut slave,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::from_ref(&size).cast_mut(),
            )
        };
        if opened != 0 {
            return Err(io::Error::last_os_error());
        }
        // SAFETY: openpty returned two fresh descriptors this function owns.
        let master = unsafe { File::from_raw_fd(master) };
        let slave = unsafe { File::from_raw_fd(slave) };
        command
            .env("TERM", "xterm-256color")
            .stdin(Stdio::from(slave.try_clone()?))
            .stdout(Stdio::from(slave.try_clone()?))
            .stderr(Stdio::from(slave));
        // SAFETY: only async-signal-safe calls run between fork and exec. The
        // child leads a new session whose terminal is the slave on its stdin,
        // so its process ID is also its group ID for the tree kill.
        unsafe {
            command.pre_exec(|| {
                if libc::setsid() < 0 {
                    return Err(io::Error::last_os_error());
                }
                if libc::ioctl(0, libc::TIOCSCTTY as _, 0) < 0 {
                    return Err(io::Error::last_os_error());
                }
                Ok(())
            });
        }
        let child = command.spawn()?;
        // The command held the slave ends; the parent keeps none of them.
        drop(command);
        let reader = master.try_clone()?;
        Ok((Inner { child, master }, Box::new(reader)))
    }

    impl Inner {
        pub(super) fn write(&mut self, bytes: &[u8]) -> io::Result<()> {
            self.master.write_all(bytes)
        }

        pub(super) fn try_wait(&mut self) -> io::Result<Option<i32>> {
            Ok(self
                .child
                .try_wait()?
                .map(|status| status.code().unwrap_or(-1)))
        }

        pub(super) fn terminate(&mut self) {
            crate::process::terminate_process_tree(&mut self.child);
            let _ = self.child.wait();
        }
    }

    impl Drop for Inner {
        fn drop(&mut self) {
            if matches!(self.child.try_wait(), Ok(None)) {
                self.terminate();
            }
        }
    }
}

#[cfg(windows)]
mod imp {
    use super::{COLUMNS, ROWS};
    use std::ffi::{c_void, OsStr, OsString};
    use std::fs::File;
    use std::io::{self, Read, Write};
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::io::FromRawHandle;
    use std::process::Command;
    use windows_sys::Win32::Foundation::{
        CloseHandle, HANDLE, INVALID_HANDLE_VALUE, WAIT_OBJECT_0,
    };
    use windows_sys::Win32::System::Console::{
        ClosePseudoConsole, CreatePseudoConsole, COORD, HPCON,
    };
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        SetInformationJobObject, TerminateJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };
    use windows_sys::Win32::System::Pipes::CreatePipe;
    use windows_sys::Win32::System::Threading::{
        CreateProcessW, DeleteProcThreadAttributeList, GetExitCodeProcess,
        InitializeProcThreadAttributeList, ResumeThread, UpdateProcThreadAttribute,
        WaitForSingleObject, CREATE_SUSPENDED, CREATE_UNICODE_ENVIRONMENT,
        EXTENDED_STARTUPINFO_PRESENT, PROCESS_INFORMATION, PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE,
        STARTF_USESTDHANDLES, STARTUPINFOEXW,
    };

    pub(super) struct Inner {
        process: HANDLE,
        job: HANDLE,
        console: HPCON,
        input: File,
    }

    fn wide(text: &OsStr) -> Vec<u16> {
        text.encode_wide().chain(std::iter::once(0)).collect()
    }

    /// One argument quoted the way the Windows C runtime reads it back.
    fn quote(argument: &OsStr) -> Vec<u16> {
        let units: Vec<u16> = argument.encode_wide().collect();
        let plain = !units.is_empty()
            && !units
                .iter()
                .any(|&unit| matches!(unit, 0x20 | 0x09 | 0x0a | 0x0b | 0x22));
        if plain {
            return units;
        }
        let mut out = vec![u16::from(b'"')];
        let mut backslashes = 0;
        for unit in units {
            if unit == u16::from(b'\\') {
                backslashes += 1;
                continue;
            }
            if unit == u16::from(b'"') {
                out.extend(std::iter::repeat_n(u16::from(b'\\'), backslashes * 2 + 1));
            } else {
                out.extend(std::iter::repeat_n(u16::from(b'\\'), backslashes));
            }
            backslashes = 0;
            out.push(unit);
        }
        out.extend(std::iter::repeat_n(u16::from(b'\\'), backslashes * 2));
        out.push(u16::from(b'"'));
        out
    }

    /// The environment block of a command that cleared its environment: only
    /// the variables it set, sorted by name as Windows expects.
    fn environment_block(command: &Command) -> Vec<u16> {
        let mut variables: Vec<(OsString, OsString)> = command
            .get_envs()
            .filter_map(|(name, value)| Some((name.to_owned(), value?.to_owned())))
            .collect();
        variables.sort_by_key(|(name, _)| name.to_string_lossy().to_uppercase());
        let mut block = Vec::new();
        for (name, value) in variables {
            block.extend(name.encode_wide());
            block.push(u16::from(b'='));
            block.extend(value.encode_wide());
            block.push(0);
        }
        if block.is_empty() {
            block.push(0);
        }
        block.push(0);
        block
    }

    fn last_error(what: &str) -> io::Error {
        io::Error::other(format!("{what}: {}", io::Error::last_os_error()))
    }

    pub(super) fn spawn(command: Command) -> io::Result<(Inner, Box<dyn Read + Send>)> {
        let program = command.get_program().to_owned();
        let mut line: Vec<u16> = quote(&program);
        for argument in command.get_args() {
            line.push(u16::from(b' '));
            line.extend(quote(argument));
        }
        line.push(0);
        let application = wide(&program);
        let directory = command.get_current_dir().map(|path| wide(path.as_os_str()));
        let environment = environment_block(&command);
        // SAFETY: every handle below is created here, checked, and either
        // handed to its owner or closed on each path. The attribute list buffer
        // outlives CreateProcessW, and the command line is a writable buffer.
        unsafe {
            let (mut input_read, mut input_write): (HANDLE, HANDLE) =
                (std::ptr::null_mut(), std::ptr::null_mut());
            let (mut output_read, mut output_write): (HANDLE, HANDLE) =
                (std::ptr::null_mut(), std::ptr::null_mut());
            if CreatePipe(&mut input_read, &mut input_write, std::ptr::null(), 0) == 0 {
                return Err(last_error("input pipe"));
            }
            if CreatePipe(&mut output_read, &mut output_write, std::ptr::null(), 0) == 0 {
                CloseHandle(input_read);
                CloseHandle(input_write);
                return Err(last_error("output pipe"));
            }
            let mut console: HPCON = 0;
            let size = COORD {
                X: COLUMNS as i16,
                Y: ROWS as i16,
            };
            let created = CreatePseudoConsole(size, input_read, output_write, 0, &mut console);
            // The pseudo console holds its own copies of these two ends.
            CloseHandle(input_read);
            CloseHandle(output_write);
            if created < 0 {
                CloseHandle(input_write);
                CloseHandle(output_read);
                return Err(io::Error::other(format!(
                    "CreatePseudoConsole failed: {created:#x}"
                )));
            }
            let fail = |error: io::Error, input_write: HANDLE, output_read: HANDLE| {
                ClosePseudoConsole(console);
                CloseHandle(input_write);
                CloseHandle(output_read);
                error
            };
            let mut list_size = 0_usize;
            InitializeProcThreadAttributeList(std::ptr::null_mut(), 1, 0, &mut list_size);
            let mut list_buffer = vec![0_u8; list_size];
            let list = list_buffer.as_mut_ptr().cast::<c_void>();
            if InitializeProcThreadAttributeList(list, 1, 0, &mut list_size) == 0 {
                return Err(fail(last_error("attribute list"), input_write, output_read));
            }
            if UpdateProcThreadAttribute(
                list,
                0,
                PROC_THREAD_ATTRIBUTE_PSEUDOCONSOLE as usize,
                console as *const c_void,
                std::mem::size_of::<HPCON>(),
                std::ptr::null_mut(),
                std::ptr::null(),
            ) == 0
            {
                DeleteProcThreadAttributeList(list);
                return Err(fail(
                    last_error("pseudo console attribute"),
                    input_write,
                    output_read,
                ));
            }
            let mut startup: STARTUPINFOEXW = std::mem::zeroed();
            startup.StartupInfo.cb = std::mem::size_of::<STARTUPINFOEXW>() as u32;
            // A parent whose own standard handles are redirected would hand
            // them on; invalid handles make the program use the console.
            startup.StartupInfo.dwFlags = STARTF_USESTDHANDLES;
            startup.StartupInfo.hStdInput = INVALID_HANDLE_VALUE;
            startup.StartupInfo.hStdOutput = INVALID_HANDLE_VALUE;
            startup.StartupInfo.hStdError = INVALID_HANDLE_VALUE;
            startup.lpAttributeList = list;
            let mut information: PROCESS_INFORMATION = std::mem::zeroed();
            let started = CreateProcessW(
                application.as_ptr(),
                line.as_mut_ptr(),
                std::ptr::null(),
                std::ptr::null(),
                0,
                EXTENDED_STARTUPINFO_PRESENT | CREATE_UNICODE_ENVIRONMENT | CREATE_SUSPENDED,
                environment.as_ptr().cast::<c_void>(),
                directory
                    .as_ref()
                    .map_or(std::ptr::null(), |directory| directory.as_ptr()),
                &startup.StartupInfo,
                &mut information,
            );
            DeleteProcThreadAttributeList(list);
            if started == 0 {
                return Err(fail(last_error("CreateProcessW"), input_write, output_read));
            }
            // A job object ends the program and its children with the app.
            let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let contained = !job.is_null()
                && SetInformationJobObject(
                    job,
                    JobObjectExtendedLimitInformation,
                    (&limits as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(),
                    std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
                ) != 0
                && AssignProcessToJobObject(job, information.hProcess) != 0;
            if !contained {
                let error = last_error("process containment");
                if !job.is_null() {
                    CloseHandle(job);
                }
                windows_sys::Win32::System::Threading::TerminateProcess(information.hProcess, 1);
                CloseHandle(information.hThread);
                CloseHandle(information.hProcess);
                return Err(fail(error, input_write, output_read));
            }
            ResumeThread(information.hThread);
            CloseHandle(information.hThread);
            let reader = File::from_raw_handle(output_read);
            let input = File::from_raw_handle(input_write);
            Ok((
                Inner {
                    process: information.hProcess,
                    job,
                    console,
                    input,
                },
                Box::new(reader),
            ))
        }
    }

    impl Inner {
        pub(super) fn write(&mut self, bytes: &[u8]) -> io::Result<()> {
            self.input.write_all(bytes)
        }

        pub(super) fn try_wait(&mut self) -> io::Result<Option<i32>> {
            // SAFETY: the process handle is valid until this value drops.
            unsafe {
                if WaitForSingleObject(self.process, 0) != WAIT_OBJECT_0 {
                    return Ok(None);
                }
                let mut code = 0_u32;
                if GetExitCodeProcess(self.process, &mut code) == 0 {
                    return Err(last_error("exit code"));
                }
                Ok(Some(code as i32))
            }
        }

        pub(super) fn terminate(&mut self) {
            // SAFETY: the job handle is valid until this value drops.
            unsafe {
                TerminateJobObject(self.job, 1);
            }
        }
    }

    impl Drop for Inner {
        fn drop(&mut self) {
            // SAFETY: this value owns the three handles, closes each once and
            // ends the program first, so closing the console cannot wait on it.
            unsafe {
                TerminateJobObject(self.job, 1);
                ClosePseudoConsole(self.console);
                CloseHandle(self.job);
                CloseHandle(self.process);
            }
        }
    }
}

#[cfg(not(any(unix, windows)))]
mod imp {
    use std::io::{self, Read};
    use std::process::Command;

    pub(super) struct Inner;

    pub(super) fn spawn(_command: Command) -> io::Result<(Inner, Box<dyn Read + Send>)> {
        Err(io::Error::other("no pseudo terminal on this platform"))
    }

    impl Inner {
        pub(super) fn write(&mut self, _bytes: &[u8]) -> io::Result<()> {
            Ok(())
        }
        pub(super) fn try_wait(&mut self) -> io::Result<Option<i32>> {
            Ok(Some(1))
        }
        pub(super) fn terminate(&mut self) {}
    }
}

#[cfg(test)]
mod tests {
    use super::strip_terminal_sequences;
    #[cfg(windows)]
    use super::Pty;

    /// A shell command line on a pseudo console must print through it.
    #[cfg(windows)]
    #[test]
    fn a_program_on_the_windows_pseudo_console_prints_through_it() {
        let mut command = std::process::Command::new("C:\\Windows\\System32\\cmd.exe");
        command.args(["/c", "echo pty-hello"]).env_clear();
        command.env("SystemRoot", "C:\\Windows");
        let mut pty = Pty::spawn(command).expect("the pseudo console starts");
        let mut seen = Vec::new();
        let started = std::time::Instant::now();
        while started.elapsed() < std::time::Duration::from_secs(15) {
            seen.extend(pty.drain());
            if String::from_utf8_lossy(&seen).contains("pty-hello") {
                return;
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
        panic!(
            "no output through the pseudo console: {:?}, reader: {:?}, exit: {:?}",
            String::from_utf8_lossy(&seen),
            pty.reader_end(),
            pty.try_wait()
        );
    }

    #[test]
    fn strips_colour_cursor_and_title_sequences() {
        let raw = b"\x1b[?25l\x1b[1;32mSign in\x1b[0m\r\n\x1b]0;title\x07done\x1b[2K";
        assert_eq!(strip_terminal_sequences(raw), "Sign in\ndone");
    }

    #[test]
    fn a_cursor_move_to_another_row_starts_a_line_and_one_on_the_same_row_does_not() {
        let raw = b"\x1b[2;1Hhttps://accounts.google.com/o/oauth2/v2/auth?a=b\x1b[2;40H&c=d\x1b[3;1HWaiting";
        assert_eq!(
            strip_terminal_sequences(raw),
            "\nhttps://accounts.google.com/o/oauth2/v2/auth?a=b&c=d\nWaiting"
        );
    }

    #[test]
    fn keeps_a_link_whole() {
        let raw = b"navigate to:\r\n\x1b[4mhttps://accounts.google.com/o/oauth2/v2/auth?a=b&c=d\x1b[24m\r\n";
        assert_eq!(
            strip_terminal_sequences(raw),
            "navigate to:\nhttps://accounts.google.com/o/oauth2/v2/auth?a=b&c=d\n"
        );
    }
}
