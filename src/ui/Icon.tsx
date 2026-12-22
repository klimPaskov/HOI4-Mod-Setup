// Every icon of the desktop app and the web edition. One family (Lucide), one grid of 24, one line weight.
// No other file draws an svg, except for the logos of other products below.
import {
  Archive, ArrowLeft, ArrowUpRight, BookOpen, Box, Boxes, Bug, Check, ChevronDown, ChevronRight, CircleAlert, CircleCheck, CircleHelp,
  CirclePlay, CircleUser, CircleX, ClipboardList, Code, Copy, Eye, EyeOff, FileText, FolderPlus, FolderSearch, GitBranch,
  Image, Info, KeyRound, LayoutGrid, LoaderCircle, MessageCircle, Pencil, Play, Plus, RefreshCw, Rocket, Search, Settings, ShieldAlert, ShieldCheck,
  SlidersHorizontal, Sparkles, SquareTerminal, TriangleAlert, WandSparkles, Workflow, Wrench, X, Zap, type LucideIcon,
} from "lucide-react";

const ICONS = {
  about: Info, account: CircleUser, archive: Archive, assistant: Sparkles, back: ArrowLeft, book: BookOpen, box: Box, boxes: Boxes, bug: Bug,
  check: Check, chevronDown: ChevronDown, chevronRight: ChevronRight, clients: SquareTerminal, clipboard: ClipboardList, close: X, code: Code,
  copy: Copy, edit: Pencil, error: CircleX, external: ArrowUpRight, eye: Eye, eyeOff: EyeOff, file: FileText, folderSearch: FolderSearch,
  git: GitBranch, help: CircleHelp, image: Image, info: Info, install: Rocket, key: KeyRound, loader: LoaderCircle, message: MessageCircle, newMod: FolderPlus,
  notice: CircleAlert, parts: LayoutGrid, permission: ShieldAlert, play: Play, playCircle: CirclePlay, plus: Plus, privacy: ShieldCheck,
  refresh: RefreshCw, search: Search, settings: Settings, sliders: SlidersHorizontal, success: CircleCheck, wand: WandSparkles,
  warning: TriangleAlert, workflow: Workflow, wrench: Wrench, zap: Zap,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

/** 20 px in lines of text and buttons, 24 px in lists and headers, 32 px on cards. */
export type IconSize = 20 | 24 | 32;

/** Decoration only: the words beside an icon carry its meaning for screen readers. */
export function Icon({ name, size = 20, className }: { name: IconName; size?: IconSize; className?: string }) {
  const Glyph = ICONS[name];
  // The line stays 2 px at every size.
  return <Glyph className={["icon", `icon-${name}`, className].filter(Boolean).join(" ")} size={size} strokeWidth={2} absoluteStrokeWidth aria-hidden="true" focusable="false" />;
}
