#!/usr/bin/env python3
"""Temporarily hide Stripe checkout buttons while preserving Stripe code.

The script targets the shared Next.js pricing component used by the related
sites. It defaults to a dry run, requires a PayPal checkout implementation,
and can restore Stripe later by changing the feature flag back to true.
"""

from __future__ import annotations

import argparse
import difflib
import re
import subprocess
import sys
from pathlib import Path


DEFAULT_TARGET = Path("components/blocks/pricing-i18n/index.tsx")
FLAG_NAME = "STRIPE_CHECKOUT_ENABLED"
FLAG_PATTERN = re.compile(
    rf"const {FLAG_NAME} = (?P<value>true|false);"
)
STRIPE_BUTTON_PATTERN = re.compile(
    r"^(?P<indent>[ \t]*)<Button\b"
    r"(?:(?!</Button>).)*?handleCheckout\("
    r"(?:(?!</Button>).)*?</Button>",
    re.MULTILINE | re.DOTALL,
)


def target_is_dirty(project: Path, target: Path) -> bool:
    if not (project / ".git").exists():
        return False
    result = subprocess.run(
        ["git", "status", "--short", "--", str(target)],
        cwd=project,
        check=False,
        capture_output=True,
        text=True,
    )
    return bool(result.stdout.strip())


def add_flag(text: str) -> tuple[str, bool]:
    if FLAG_PATTERN.search(text):
        return text, False

    paypal_flag = re.search(
        r"^const PAYPAL_CHECKOUT_ENABLED = (?:true|false);$",
        text,
        re.MULTILINE,
    )
    if paypal_flag:
        position = paypal_flag.end()
        return (
            text[:position]
            + f"\nconst {FLAG_NAME} = false;"
            + text[position:],
            True,
        )

    import_block = re.match(
        r'^(?:"use client";\n\n)?(?:import[\s\S]*?;\n)+',
        text,
    )
    if not import_block:
        raise RuntimeError("could not find a safe import/constant anchor")

    position = import_block.end()
    return (
        text[:position]
        + f"\n// Set to true to restore the preserved Stripe checkout UI.\n"
        + f"const {FLAG_NAME} = false;\n"
        + text[position:],
        True,
    )


def wrap_stripe_buttons(text: str) -> tuple[str, int, int]:
    wrapped = 0
    already_wrapped = 0

    def replace(match: re.Match[str]) -> str:
        nonlocal wrapped, already_wrapped
        prefix = text[max(0, match.start() - 240) : match.start()]
        if re.search(
            rf"\{{{FLAG_NAME}\s*&&\s*\(\s*$",
            prefix,
        ):
            already_wrapped += 1
            return match.group(0)

        indent = match.group("indent")
        block = match.group(0)
        indented_block = "\n".join(
            f"  {line.rstrip()}" if line else line for line in block.split("\n")
        )
        wrapped += 1
        return (
            f"{indent}{{{FLAG_NAME} && (\n"
            f"{indented_block}\n"
            f"{indent})}}"
        )

    return STRIPE_BUTTON_PATTERN.sub(replace, text), wrapped, already_wrapped


def clean_wrapped_trailing_whitespace(text: str) -> tuple[str, int]:
    pattern = re.compile(
        rf"^(?P<indent>[ \t]*)\{{{FLAG_NAME} && \(\n"
        rf"(?P<body>.*?)\n(?P=indent)\)\}}",
        re.MULTILINE | re.DOTALL,
    )
    changes = 0

    def replace(match: re.Match[str]) -> str:
        nonlocal changes
        body = match.group("body")
        cleaned = "\n".join(line.rstrip() for line in body.split("\n"))
        if cleaned != body:
            changes += 1
        return (
            f"{match.group('indent')}{{{FLAG_NAME} && (\n"
            f"{cleaned}\n"
            f"{match.group('indent')})}}"
        )

    return pattern.sub(replace, text), changes


def adjust_payment_grids(text: str) -> tuple[str, int]:
    replacements = {
        '<div className={`mt-5 grid gap-3 ${PAYPAL_CHECKOUT_ENABLED ?':
            '<div className={`mt-5 grid gap-3 ${STRIPE_CHECKOUT_ENABLED && PAYPAL_CHECKOUT_ENABLED ?',
        '<div className={`mt-5 grid gap-3 ${PAYPAL_CHECKOUT_ENABLED && currency !== "cny" ?':
            '<div className={`mt-5 grid gap-3 ${STRIPE_CHECKOUT_ENABLED && PAYPAL_CHECKOUT_ENABLED && currency !== "cny" ?',
        '<div className={`grid gap-2 ${PAYPAL_CHECKOUT_ENABLED ?':
            '<div className={`grid gap-2 ${STRIPE_CHECKOUT_ENABLED && PAYPAL_CHECKOUT_ENABLED ?',
        '<div className={`grid gap-2 ${PAYPAL_CHECKOUT_ENABLED && currency !== "cny" ?':
            '<div className={`grid gap-2 ${STRIPE_CHECKOUT_ENABLED && PAYPAL_CHECKOUT_ENABLED && currency !== "cny" ?',
        '<div className="mt-5 grid gap-3 sm:grid-cols-2">':
            '<div className={`mt-5 grid gap-3 ${STRIPE_CHECKOUT_ENABLED && PAYPAL_CHECKOUT_ENABLED ? "sm:grid-cols-2" : ""}`}>',
        '<div className="mt-5 grid gap-3 sm:grid-cols-[1.18fr_0.82fr]">':
            '<div className={`mt-5 grid gap-3 ${STRIPE_CHECKOUT_ENABLED && PAYPAL_CHECKOUT_ENABLED ? "sm:grid-cols-[1.18fr_0.82fr]" : ""}`}>',
        '<div className="grid grid-cols-2 gap-2">':
            '<div className={`grid gap-2 ${STRIPE_CHECKOUT_ENABLED && PAYPAL_CHECKOUT_ENABLED ? "grid-cols-2" : "grid-cols-1"}`}>',
        '<div className="grid grid-cols-[1.18fr_0.82fr] gap-2">':
            '<div className={`grid gap-2 ${STRIPE_CHECKOUT_ENABLED && PAYPAL_CHECKOUT_ENABLED ? "grid-cols-[1.18fr_0.82fr]" : "grid-cols-1"}`}>',
    }

    changes = 0
    for old, new in replacements.items():
        count = text.count(old)
        if count:
            text = text.replace(old, new)
            changes += count
    return text, changes


def transform_hide(text: str) -> tuple[str, list[str]]:
    if "handlePayPalCheckout" not in text:
        raise RuntimeError("PayPal checkout UI was not found; refusing to hide Stripe")
    if "handleCheckout" not in text:
        raise RuntimeError("Stripe checkout UI was not found")

    updated, flag_added = add_flag(text)
    updated, wrapped, already_wrapped = wrap_stripe_buttons(updated)
    updated, cleaned = clean_wrapped_trailing_whitespace(updated)
    updated, grids = adjust_payment_grids(updated)

    if wrapped == 0 and already_wrapped == 0:
        raise RuntimeError("no supported Stripe <Button> entrypoint was found")

    notes = [
        f"feature flag: {'added' if flag_added else 'already present'}",
        f"Stripe buttons wrapped: {wrapped}",
        f"Stripe buttons already wrapped: {already_wrapped}",
        f"wrapped blocks whitespace-cleaned: {cleaned}",
        f"payment grids adjusted: {grids}",
    ]
    return updated, notes


def transform_restore(text: str) -> tuple[str, list[str]]:
    match = FLAG_PATTERN.search(text)
    if not match:
        raise RuntimeError("Stripe feature flag was not found; nothing to restore")
    updated = FLAG_PATTERN.sub(f"const {FLAG_NAME} = true;", text, count=1)
    state = "already restored" if updated == text else "restored"
    return updated, [f"Stripe checkout: {state}"]


def process_project(
    project: Path,
    target: Path,
    apply: bool,
    restore: bool,
    allow_dirty_target: bool,
) -> tuple[bool, bool]:
    path = project / target
    print(f"\n[{project.name}] {path}")
    if not path.is_file():
        print("ERROR: pricing component not found", file=sys.stderr)
        return False, False
    if apply and target_is_dirty(project, target) and not allow_dirty_target:
        print(
            "ERROR: target file has existing Git changes; use "
            "--allow-dirty-target only after reviewing the dry run",
            file=sys.stderr,
        )
        return False, False

    original = path.read_text()
    try:
        updated, notes = (
            transform_restore(original) if restore else transform_hide(original)
        )
    except RuntimeError as error:
        print(f"ERROR: {error}", file=sys.stderr)
        return False, False

    for note in notes:
        print(f"- {note}")

    if updated == original:
        print("No changes needed.")
        return True, False

    diff = "".join(
        difflib.unified_diff(
            original.splitlines(keepends=True),
            updated.splitlines(keepends=True),
            fromfile=str(path),
            tofile=str(path),
        )
    )
    if apply:
        path.write_text(updated)
        print("Applied.")
    else:
        print(diff)
        print("Dry run only. Re-run with --apply to write changes.")
    return True, True


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("projects", nargs="+", type=Path)
    parser.add_argument("--apply", action="store_true", help="write changes")
    parser.add_argument(
        "--restore",
        action="store_true",
        help="restore Stripe by setting the preserved feature flag to true",
    )
    parser.add_argument(
        "--target",
        type=Path,
        default=DEFAULT_TARGET,
        help=f"component path relative to each project (default: {DEFAULT_TARGET})",
    )
    parser.add_argument(
        "--allow-dirty-target",
        action="store_true",
        help="allow applying on a target file that already has Git changes",
    )
    args = parser.parse_args()

    failures = 0
    changed = 0
    for raw_project in args.projects:
        project = raw_project.expanduser().resolve()
        success, project_changed = process_project(
            project,
            args.target,
            args.apply,
            args.restore,
            args.allow_dirty_target,
        )
        failures += int(not success)
        changed += int(project_changed)

    print(
        f"\nSummary: {len(args.projects) - failures} succeeded, "
        f"{failures} failed, {changed} {'applied' if args.apply else 'would change'}"
    )
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
