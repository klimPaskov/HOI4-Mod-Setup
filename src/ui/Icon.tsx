// Every icon of the desktop app and the web edition. One family (Lucide), one grid of 24, one line weight.
// No other file draws an svg, except for the logos of other products below.
import {
  AppWindow, Archive, ArrowLeft, ArrowUpRight, BookOpen, Box, Boxes, Bug, Check, ChevronDown, ChevronRight, CircleAlert, CircleCheck, CircleHelp,
  CirclePlay, Download, CircleUser, CircleX, ClipboardList, Code, Compass, Copy, Eye, EyeOff, FileText, Folder, FolderPlus, FolderSearch, GitBranch, GitCompareArrows, GraduationCap,
  House, Image, Info, KeyRound, LayoutGrid, List, LoaderCircle, MessageCircle, Monitor, Pencil, PersonStanding, Play, Plug, Plus, RefreshCw, Rocket, Search, Server, Settings, ShieldAlert, ShieldCheck,
  SlidersHorizontal, Sparkles, SquareTerminal, Star, Tag, Tags, Trash2, TriangleAlert, Undo2, User, UserRound, Users, WandSparkles, Workflow, Wrench, X, Zap, type LucideIcon,
} from "lucide-react";

const ICONS = {
  about: Info, account: CircleUser, motion: PersonStanding, archive: Archive, assistant: Sparkles, back: ArrowLeft, book: BookOpen, box: Box, boxes: Boxes, bug: Bug,
  check: Check, chevronDown: ChevronDown, chevronRight: ChevronRight, clients: SquareTerminal, clipboard: ClipboardList, close: X, code: Code,
  computer: Monitor, conflict: GitCompareArrows, copy: Copy, download: Download, edit: Pencil, error: CircleX, external: ArrowUpRight, eye: Eye, eyeOff: EyeOff, file: FileText, folder: Folder, folderSearch: FolderSearch,
  git: GitBranch, guide: Compass, help: CircleHelp, home: House, image: Image, info: Info, install: Rocket, key: KeyRound, list: List, loader: LoaderCircle, message: MessageCircle, newMod: FolderPlus,
  notice: CircleAlert, parts: LayoutGrid, permission: ShieldAlert, play: Play, playCircle: CirclePlay, plug: Plug, plus: Plus, privacy: ShieldCheck,
  refresh: RefreshCw, remove: Trash2, search: Search, server: Server, settings: Settings, skills: GraduationCap, sliders: SlidersHorizontal, success: CircleCheck, undo: Undo2, user: User, users: Users, star: Star, tag: Tag, tags: Tags, portrait: UserRound, wand: WandSparkles, website: AppWindow,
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
