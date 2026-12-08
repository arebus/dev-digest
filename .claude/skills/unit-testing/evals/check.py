"""Static checks for unit-testing evals. Usage: python3 check.py <test-file>
Prints JSON with the mechanical facts the grader needs; judgement-based
assertions are graded by reading the file."""
import json
import re
import sys

src = open(sys.argv[1]).read()
lines = src.splitlines()


def prev_code_line(i):
    j = i - 1
    while j >= 0 and not lines[j].strip():
        j -= 1
    return lines[j].strip() if j >= 0 else ''


expect_lines = []
for i, line in enumerate(lines):
    s = line.strip()
    if re.match(r'^(await\s+)?expect(\.\w+)?\(', s):
        expect_lines.append(i)

uncommented = [
    i + 1 for i in expect_lines
    if not (prev_code_line(i).startswith('//') or prev_code_line(i).startswith('*') or prev_code_line(i).startswith('/*'))
    # an expect continuing a chain of expects with no comment in between counts as uncommented
]

after_each = re.search(r'afterEach\(([\s\S]*?)\n\}\);', src)
after_each_body = after_each.group(1) if after_each else ''

print(json.dumps({
    'expect_statements': len(expect_lines),
    'expect_without_comment': len(uncommented),
    'uncommented_lines': uncommented[:15],
    'snapshot': bool(re.search(r'toMatch(Inline)?Snapshot', src)),
    'setSystemTime': 'setSystemTime' in src,
    'useFakeTimers': 'useFakeTimers' in src,
    'afterEach_useRealTimers': 'useRealTimers' in after_each_body,
    'afterEach_restoreAllMocks': 'restoreAllMocks' in after_each_body,
    'afterEach_unstubAllGlobals': 'unstubAllGlobals' in after_each_body,
    'vi_mock_targets': re.findall(r"vi\.mock\(\s*['\"]([^'\"]+)", src),
    'MockLLMProvider': 'MockLLMProvider' in src,
    'llm_calls': bool(re.search(r'\.calls\b', src)),
    'stubGlobal_fetch': bool(re.search(r"stubGlobal\(\s*['\"]fetch|spyOn\(\s*globalThis\s*,\s*['\"]fetch", src)),
    'advanceTimers': bool(re.search(r'advanceTimers|runAllTimers|runOnlyPendingTimers', src)),
    'raised_timeout': bool(re.search(r'\},\s*\d{4,}\s*\)|testTimeout|setTimeout\(\s*r(esolve)?\s*,\s*\d+', src)),
}, indent=2))
