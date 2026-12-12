#!/usr/bin/env bash
# PreToolUse hook（工具：Bash）：Claude 執行 git commit 前，檢查要提交的 JPEG 有沒有 EXIF。
#
# 為什麼用 hook：照片的 EXIF 可能含拍攝位置（GPS）等個人資訊，一旦推上 GitHub Pages 就公開了。
# 寫在 rules／skill 裡的「記得移除 EXIF」模型大多會遵守但不保證；hook 一定會執行。
#
# 檢查範圍：
#   1. 暫存區（index）裡新增或修改的 JPEG，讀暫存的版本
#   2. 工作目錄裡已修改、或尚未追蹤的 JPEG：涵蓋「git add … && git commit」寫在同一行，
#      hook 執行當下還沒 add 進暫存區的情況
# 判斷方式：檔頭前 64 KB 出現 "Exif" 字串即視為含 EXIF（APP1 區段）。
#           只用 bash／git／head／grep，Windows 的 Git Bash 也能跑，不需要 Python 或 jq。
# 結果：發現就以 exit code 2 擋下這次指令，stderr 的說明會回傳給 Claude。
# 既有、這次沒有變動的圖片不檢查。

input=$(cat)
case "$input" in
  *"git commit"*|*"git -C"*commit*) ;;
  *) exit 0 ;;
esac

cd "${CLAUDE_PROJECT_DIR:-.}" 2>/dev/null || exit 0
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || exit 0

patterns=('*.jpg' '*.jpeg' '*.JPG' '*.JPEG')
bad=()

while IFS= read -r -d '' f; do
  if git show ":$f" 2>/dev/null | head -c 65536 | LC_ALL=C grep -aq 'Exif'; then
    bad+=("$f（暫存區）")
  fi
done < <(git diff --cached --name-only -z --diff-filter=ACMR -- "${patterns[@]}")

while IFS= read -r -d '' f; do
  [ -f "$f" ] || continue
  if head -c 65536 "$f" | LC_ALL=C grep -aq 'Exif'; then
    bad+=("$f（工作目錄）")
  fi
done < <(git ls-files -z --modified --others --exclude-standard -- "${patterns[@]}")

if [ ${#bad[@]} -gt 0 ]; then
  {
    echo "已擋下 git commit：以下圖片仍含 EXIF，可能帶有拍攝位置等個人資訊："
    printf '  %s\n' "${bad[@]}"
    echo "請依 .claude/skills/food-review-post/SKILL.md 的「照片處理流程」重新輸出（Pillow 存檔時不要傳 exif），重新 git add 後再提交。"
  } >&2
  exit 2
fi
exit 0
