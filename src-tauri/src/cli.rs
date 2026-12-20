//! `scribe --run-notebook <file> --project <dir>`: runs one notebook the way the app's Run
//! does, with no window, so another editor (folio in Neovim) can update the paper on save:
//! figures in figures/, values in .scribe/values.json and scribe-values.tex, the run in
//! .scribe/runs.json, and the generated package. An open Scribe notices the new outputs
//! (diskwatch.ts) and compiles. The log goes to stderr, one line saying what happened to
//! stdout; the exit code is 0 when the notebook ran, 1 when it failed and 2 for bad arguments.

use crate::{generate_style, mcp::words, parse_notebook, run_notebook_blocking};
use std::path::{Path, PathBuf};

/// The folder after `--project`, which `flag` needs.
pub fn project_arg(args: &[String], flag: &str) -> Result<PathBuf, String> {
    let project = args
        .windows(2)
        .find(|w| w[0] == "--project")
        .map(|w| w[1].clone())
        .ok_or(format!("{flag} needs --project <folder>: the Scribe project to work on."))?;
    let root = Path::new(&project).canonicalize().map_err(|e| format!("Can't open the project folder {project}: {e}"))?;
    if !root.is_dir() {
        return Err(format!("{project} isn't a folder."));
    }
    Ok(root)
}

/// `file` (absolute, or relative to `cwd`) as a path in the project the way the app writes
/// them (`list_files`): values.json and runs.json are keyed by it.
pub fn rel_in_project(root: &Path, file: &str, cwd: &Path) -> Result<String, String> {
    let path = Path::new(file);
    let full = if path.is_absolute() { path.to_path_buf() } else { cwd.join(path) };
    let real = full.canonicalize().map_err(|e| format!("Can't find {file}: {e}"))?;
    let rel = real.strip_prefix(root).map_err(|_| format!("{file} isn't in the project {}.", root.display()))?;
    if rel.as_os_str().is_empty() {
        return Err(format!("{file} is the project folder, not a notebook."));
    }
    Ok(rel.to_string_lossy().replace('\\', "/"))
}

pub fn run_notebook_from_args(args: &[String]) -> i32 {
    let usage = "Usage: scribe --run-notebook <notebook.ipynb|notebook.py> --project <folder>";
    let file = match args.windows(2).find(|w| w[0] == "--run-notebook").map(|w| w[1].clone()) {
        Some(f) if !f.starts_with("--") => f,
        _ => {
            eprintln!("{usage}");
            return 2;
        }
    };
    let prepared = project_arg(args, "--run-notebook").and_then(|root| {
        let cwd = std::env::current_dir().map_err(|e| e.to_string())?;
        let rel = rel_in_project(&root, &file, &cwd)?;
        Ok((root.to_string_lossy().into_owned(), rel))
    });
    let (root, rel) = match prepared {
        Ok(p) => p,
        Err(e) => {
            eprintln!("{e}\n{usage}");
            return 2;
        }
    };
    let result = match run_notebook_blocking(&root, &rel) {
        Ok(r) => r,
        Err(e) => {
            println!("Failed: {}", words(e));
            return 1;
        }
    };
    eprint!("{}", result.log);
    if !result.ok {
        let last = result.log.lines().rev().find(|l| !l.trim().is_empty()).unwrap_or_default();
        println!("Failed: {rel}: {}", last.trim());
        return 1;
    }
    if let Err(e) = generate_style(root.clone()) {
        println!("Failed: ran {rel}, but couldn't write the figures package: {e}");
        return 1;
    }
    let values = parse_notebook(root, rel.clone()).map(|info| info.value_names.len()).unwrap_or(0);
    let plural = |n: usize, word: &str| format!("{n} {word}{}", if n == 1 { "" } else { "s" });
    println!("Ran {rel}: {}, {}.", plural(result.figures.len(), "figure"), plural(values, "value"));
    0
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_project(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("scribe-cli-{name}-{}", std::process::id()));
        std::fs::create_dir_all(dir.join("notebooks")).unwrap();
        dir.canonicalize().unwrap()
    }

    #[test]
    fn notebook_paths_are_project_paths() {
        let root = temp_project("paths");
        std::fs::write(root.join("notebooks/a.py"), "# %%\n").unwrap();
        let elsewhere = std::env::temp_dir();
        let want = Ok("notebooks/a.py".to_string());
        assert_eq!(rel_in_project(&root, &root.join("notebooks/a.py").to_string_lossy(), &elsewhere), want);
        assert_eq!(rel_in_project(&root, "notebooks/a.py", &root), want);
        assert_eq!(rel_in_project(&root, "./a.py", &root.join("notebooks")), want);
        assert_eq!(rel_in_project(&root, "../notebooks/./a.py", &root.join("notebooks")), want);
        assert!(rel_in_project(&root, "notebooks/missing.py", &root).is_err());
        assert!(rel_in_project(&root, ".", &root).is_err());
        let outside = elsewhere.join(format!("scribe-cli-outside-{}.py", std::process::id()));
        std::fs::write(&outside, "").unwrap();
        assert!(rel_in_project(&root, &outside.to_string_lossy(), &root).is_err());
        let _ = std::fs::remove_file(outside);
        // the project reached through a symlink is still the project
        #[cfg(unix)]
        {
            let link = std::env::temp_dir().join(format!("scribe-cli-link-{}", std::process::id()));
            let _ = std::fs::remove_file(&link);
            std::os::unix::fs::symlink(&root, &link).unwrap();
            assert_eq!(rel_in_project(&root, &link.join("notebooks/a.py").to_string_lossy(), &elsewhere), want);
            let _ = std::fs::remove_file(link);
        }
    }

    #[test]
    fn runs_a_notebook_for_another_editor() {
        let args = |v: &[&str]| v.iter().map(|s| s.to_string()).collect::<Vec<_>>();
        let root = temp_project("run");
        let project = root.to_string_lossy().into_owned();
        assert_eq!(run_notebook_from_args(&args(&["scribe", "--run-notebook", "--project", &project])), 2);
        assert_eq!(run_notebook_from_args(&args(&["scribe", "--run-notebook", "notebooks/a.py"])), 2);

        std::fs::write(root.join("notebooks/a.py"), "# %%\nnbval(\"answer\", 42)\n").unwrap();
        let file = root.join("notebooks/a.py").to_string_lossy().into_owned();
        let code = run_notebook_from_args(&args(&["scribe", "--run-notebook", &file, "--project", &project]));
        if code == 1 && std::process::Command::new("python3").arg("--version").output().is_err() {
            return; // no python here
        }
        assert_eq!(code, 0);
        let values = std::fs::read_to_string(root.join(".scribe/values.json")).unwrap();
        assert!(values.contains("\"notebooks/a.py\""), "{values}");
        assert!(std::fs::read_to_string(root.join("scribe-values.tex")).unwrap().contains("nbval@answer"));
        assert!(root.join("scribe-figures.sty").is_file());
        let info = parse_notebook(project.clone(), "notebooks/a.py".into()).unwrap();
        assert!(info.stale.is_empty(), "{:?}", info.stale);
        assert!(!std::fs::read_dir(&root).unwrap().any(|e| e.unwrap().file_name().to_string_lossy().starts_with(".scribe-runner")));

        std::fs::write(root.join("notebooks/a.py"), "# %%\nraise ValueError('bad data')\n").unwrap();
        assert_eq!(run_notebook_from_args(&args(&["scribe", "--run-notebook", &file, "--project", &project])), 1);
        let _ = std::fs::remove_dir_all(root);
    }
}
