// The words of the "Help improve these tools" setting, shared by the desktop
// app and the web edition. The paragraph is the improvement loop contract's,
// word for word (hoi4-factory docs/02-architecture/improvement-loop-contract.md,
// section 2). This file imports nothing, so the web bundle can use it.

export const USAGE_DATA_TITLE = "Help improve these tools";
export const USAGE_SENT_FILE = "~/.hoi4-agent/usage-data/sent.jsonl";
/** The contract's paragraph before the file name. */
export const USAGE_PARAGRAPH_LEAD = "Help improve these tools. When this is on, the tools send short anonymous reports: the kind of task, whether it worked, which tool step failed with its error code, counts such as retries, your system and agent type, a random id you can reset, and sometimes one generic sentence about a feature you missed, shown to you first. They never send your prompts or conversations, your mod's files or names, file paths, account names or keys. Reports are kept for 180 days. You can turn this off at any time, and";
/** The paragraph exactly as the contract writes it, for tests and plain text. */
export const USAGE_PARAGRAPH = `${USAGE_PARAGRAPH_LEAD} ${USAGE_SENT_FILE} lists every report sent.`;
export const USAGE_CONFIRM_LINE = "Your choice is saved when you choose Next. Nothing is saved or sent before that.";
/** What the web edition says instead of the box: a page cannot keep the setting or send reports. */
export const USAGE_WEB_NOTE = "This page sends no usage reports and keeps no setting for them. The desktop app asks for this setting when it sets up a project, and without the desktop app your agent asks once with the same words the first time the tools run.";

export const REPORT_TOOL_FAULTS_TITLE = "Report tool faults";
/** D-395. The kit's .tools/report_fault.py reads the choice from the mod's .hoi4-agent/settings.json. */
export const REPORT_TOOL_FAULTS_SENTENCE = "When a tool fails at something that should work, your agent files an issue on that tool's GitHub page from your account, with no mod content, and tells you what it filed. Turn it off to be asked first.";
