//! The kit's preview gallery: static pages the kit writes into each mod under
//! `.hoi4-agent/previews/` (previews, prototype pages and image batches, one
//! frame with a tab bar). Setup only opens the first page that exists in the
//! system browser. It never opens a path the renderer supplies, and it skips
//! a page reached through a symlink or junction.

use std::path::{Path, PathBuf};

/// The gallery folder, relative to the project root.
pub const GALLERY_DIR: [&str; 2] = [".hoi4-agent", "previews"];

/// The pages that open the gallery, in the order Setup tries them.
pub const ENTRY_PAGES: [&str; 3] = ["index.html", "prototypes.html", "imagegen.html"];

/// The first entry page that exists as a regular file, with no link on the
/// way from the project root.
pub fn entry_page(root: &Path) -> Option<PathBuf> {
    let mut folder = root.to_path_buf();
    for part in GALLERY_DIR {
        folder.push(part);
        // symlink_metadata does not follow links, so a linked folder is not a
        // directory here.
        if !std::fs::symlink_metadata(&folder).ok()?.is_dir() {
            return None;
        }
    }
    ENTRY_PAGES
        .iter()
        .map(|name| folder.join(name))
        .find(|page| std::fs::symlink_metadata(page).is_ok_and(|metadata| metadata.is_file()))
}

/// The path as the system opener expects it: Windows openers do not take the
/// `\\?\` form that canonicalisation produces.
pub fn opener_argument(page: &Path) -> String {
    let text = page.to_string_lossy();
    if let Some(rest) = text.strip_prefix(r"\\?\UNC\") {
        return format!(r"\\{rest}");
    }
    text.strip_prefix(r"\\?\").unwrap_or(&text).to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn gallery(root: &Path) -> PathBuf {
        let folder = root.join(".hoi4-agent").join("previews");
        std::fs::create_dir_all(&folder).unwrap();
        folder
    }

    #[test]
    fn no_gallery_means_no_page() {
        let root = tempfile::tempdir().unwrap();
        assert_eq!(entry_page(root.path()), None);
        gallery(root.path());
        assert_eq!(entry_page(root.path()), None);
    }

    #[test]
    fn the_first_existing_page_opens_the_gallery() {
        let root = tempfile::tempdir().unwrap();
        let folder = gallery(root.path());
        std::fs::write(folder.join("imagegen.html"), "<html></html>").unwrap();
        assert_eq!(entry_page(root.path()), Some(folder.join("imagegen.html")));
        std::fs::write(folder.join("prototypes.html"), "<html></html>").unwrap();
        assert_eq!(
            entry_page(root.path()),
            Some(folder.join("prototypes.html"))
        );
        std::fs::write(folder.join("index.html"), "<html></html>").unwrap();
        assert_eq!(entry_page(root.path()), Some(folder.join("index.html")));
    }

    #[test]
    fn a_folder_named_like_a_page_is_not_a_page() {
        let root = tempfile::tempdir().unwrap();
        let folder = gallery(root.path());
        std::fs::create_dir(folder.join("index.html")).unwrap();
        std::fs::write(folder.join("prototypes.html"), "<html></html>").unwrap();
        assert_eq!(
            entry_page(root.path()),
            Some(folder.join("prototypes.html"))
        );
    }

    #[cfg(unix)]
    #[test]
    fn a_linked_page_or_folder_is_skipped() {
        let root = tempfile::tempdir().unwrap();
        let outside = tempfile::tempdir().unwrap();
        std::fs::write(outside.path().join("index.html"), "<html></html>").unwrap();
        let folder = gallery(root.path());
        std::os::unix::fs::symlink(outside.path().join("index.html"), folder.join("index.html"))
            .unwrap();
        assert_eq!(entry_page(root.path()), None);
        std::fs::remove_dir_all(root.path().join(".hoi4-agent")).unwrap();
        std::fs::create_dir(root.path().join(".hoi4-agent")).unwrap();
        std::os::unix::fs::symlink(outside.path(), root.path().join(".hoi4-agent/previews"))
            .unwrap();
        assert_eq!(entry_page(root.path()), None);
    }

    #[test]
    fn windows_openers_get_a_plain_path() {
        assert_eq!(
            opener_argument(Path::new(
                r"\\?\C:\mods\a b\.hoi4-agent\previews\index.html"
            )),
            r"C:\mods\a b\.hoi4-agent\previews\index.html"
        );
        assert_eq!(
            opener_argument(Path::new(r"\\?\UNC\server\share\index.html")),
            r"\\server\share\index.html"
        );
        assert_eq!(
            opener_argument(Path::new("/home/a/mod/.hoi4-agent/previews/index.html")),
            "/home/a/mod/.hoi4-agent/previews/index.html"
        );
    }
}
