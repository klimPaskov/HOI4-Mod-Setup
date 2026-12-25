//! The paths a repository tracks, read straight from its index file.
//!
//! An undo asks for them to tell the user's files from its own. It must get an
//! answer where the hardened Git runner refuses to run: with a filter or a
//! credential helper in the local config, without an installed Git, in a
//! worktree or submodule, and for a repository above the mod folder. Nothing
//! here starts a program or follows a setting of the repository.

use std::fs;
use std::path::{Path, PathBuf};

const MAX_INDEX_BYTES: u64 = 256 * 1024 * 1024;

/// The tracked paths below `root`, relative to it. Empty without a repository.
/// `Err` when a repository is there and its index cannot be read.
pub(crate) fn tracked_files(root: &Path) -> Result<Vec<String>, String> {
    let Some((top, git_dir)) = root.ancestors().find_map(|folder| {
        let dot_git = folder.join(".git");
        git_directory(folder, &dot_git).map(|found| (folder, found))
    }) else {
        return Ok(Vec::new());
    };
    let git_dir = git_dir?;
    let index = git_dir.join("index");
    let length = match fs::metadata(&index) {
        Ok(metadata) => metadata.len(),
        // A repository without an index tracks nothing yet.
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(error.to_string()),
    };
    if length > MAX_INDEX_BYTES {
        return Err("the Git index is too large".into());
    }
    let bytes = fs::read(&index).map_err(|error| error.to_string())?;
    let below = root
        .strip_prefix(top)
        .map_err(|error| error.to_string())?
        .components()
        .map(|part| part.as_os_str().to_string_lossy().into_owned())
        .collect::<Vec<_>>();
    // One spelling for case and for composed or decomposed letters.
    let key = |path: &str| crate::security::canonical_relative_key(path).ok();
    let below_key = key(&below.join("/"));
    // SHA-1 repositories first, then the rare SHA-256 ones.
    let paths = parse(&bytes, 20).or_else(|_| parse(&bytes, 32))?;
    Ok(paths
        .into_iter()
        .filter_map(|path| {
            if below.is_empty() {
                return Some(path);
            }
            let (cut, _) = path.match_indices('/').nth(below.len() - 1)?;
            (key(&path[..cut]) == below_key).then(|| path[cut + 1..].to_string())
        })
        .collect())
}

/// The metadata folder behind a `.git` entry, which is a file in a worktree or
/// a submodule. `None` when `folder` is not the top of a repository.
fn git_directory(folder: &Path, dot_git: &Path) -> Option<Result<PathBuf, String>> {
    let metadata = fs::metadata(dot_git).ok()?;
    if metadata.is_dir() {
        return dot_git
            .join("HEAD")
            .exists()
            .then(|| Ok(dot_git.to_path_buf()));
    }
    Some(
        fs::read_to_string(dot_git)
            .map_err(|error| error.to_string())
            .and_then(|text| {
                text.trim()
                    .strip_prefix("gitdir:")
                    .map(|path| folder.join(path.trim()))
                    .ok_or_else(|| "the .git file names no folder".into())
            }),
    )
}

/// Index versions 2 to 4. The walk over the extensions must end exactly at the
/// closing hash, which also proves the assumed hash length.
fn parse(bytes: &[u8], hash: usize) -> Result<Vec<String>, String> {
    let broken = || "the Git index cannot be read".to_string();
    let number = |at: usize| -> Result<usize, String> {
        let field: [u8; 4] = bytes
            .get(at..at + 4)
            .and_then(|field| field.try_into().ok())
            .ok_or_else(broken)?;
        Ok(u32::from_be_bytes(field) as usize)
    };
    let version = number(4)?;
    if bytes.get(..4) != Some(b"DIRC".as_slice()) || !(2..=4).contains(&version) {
        return Err(broken());
    }
    let mut at = 12;
    let mut previous: Vec<u8> = Vec::new();
    let mut paths = Vec::new();
    for _ in 0..number(8)? {
        let start = at;
        at += 40 + hash;
        let extended = bytes.get(at).ok_or_else(broken)? & 0x40 != 0;
        at += if extended { 4 } else { 2 };
        if version == 4 {
            let mut byte = *bytes.get(at).ok_or_else(broken)?;
            at += 1;
            let mut strip = usize::from(byte & 0x7f);
            while byte & 0x80 != 0 {
                byte = *bytes.get(at).ok_or_else(broken)?;
                at += 1;
                strip = strip
                    .checked_add(1)
                    .and_then(|value| value.checked_mul(128))
                    .ok_or_else(broken)?
                    + usize::from(byte & 0x7f);
            }
            let keep = previous.len().checked_sub(strip).ok_or_else(broken)?;
            previous.truncate(keep);
        } else {
            previous.clear();
        }
        let length = bytes
            .get(at..)
            .and_then(|rest| rest.iter().position(|byte| *byte == 0))
            .ok_or_else(broken)?;
        previous.extend_from_slice(&bytes[at..at + length]);
        at += length;
        // Up to version 3 an entry is padded with 1 to 8 zero bytes.
        at += if version == 4 {
            1
        } else {
            8 - (at - start) % 8
        };
        paths.push(String::from_utf8_lossy(&previous).into_owned());
    }
    let end = bytes.len().checked_sub(hash).ok_or_else(broken)?;
    while at < end {
        // "link" and "sdir" keep entries outside this list.
        if matches!(bytes.get(at..at + 4), Some(b"link" | b"sdir")) {
            return Err("the Git index is split".into());
        }
        at = number(at + 4)?.checked_add(at + 8).ok_or_else(broken)?;
    }
    if at == end {
        Ok(paths)
    } else {
        Err(broken())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn git(folder: &Path, arguments: &[&str]) {
        let output = std::process::Command::new("git")
            .args(["-c", "user.name=t", "-c", "user.email=t@example.org"])
            .args(arguments)
            .current_dir(folder)
            .output()
            .unwrap();
        assert!(output.status.success(), "{output:?}");
    }

    /// The cases in which the hardened Git runner refuses or sees nothing.
    #[test]
    fn tracked_files_are_found_where_the_git_runner_would_not_look() {
        let outer = tempdir().unwrap();
        let top = outer.path().join("repository");
        let root = top.join("My Mod");
        fs::create_dir_all(root.join("common/ideas")).unwrap();
        assert_eq!(tracked_files(&root), Ok(Vec::new()));
        for name in [
            "a.txt",
            "common/ideas/long name äö.txt",
            "common/ideas/long.txt",
        ] {
            fs::write(root.join(name), name).unwrap();
        }
        fs::write(top.join("outside.txt"), "outside").unwrap();
        git(&top, &["init", "-q"]);
        git(&top, &["add", "."]);
        // A local filter and a credential helper make the runner refuse.
        git(&top, &["config", "filter.x.clean", "cat"]);
        let expected = Ok(vec![
            "a.txt".to_string(),
            "common/ideas/long name äö.txt".into(),
            "common/ideas/long.txt".into(),
        ]);
        assert_eq!(tracked_files(&root), expected);
        git(&top, &["update-index", "--index-version", "4"]);
        assert_eq!(tracked_files(&root), expected);
        // A worktree has a .git file.
        git(&top, &["commit", "-q", "-m", "first"]);
        let worktree = outer.path().join("worktree");
        git(&top, &["worktree", "add", "-q", worktree.to_str().unwrap()]);
        assert_eq!(tracked_files(&worktree.join("My Mod")), expected);
        fs::write(top.join(".git/index"), b"DIRC broken").unwrap();
        assert!(tracked_files(&root).is_err());
    }
}
