import sys

PAIRS = {")": "(", "]": "[", "}": "{"}


def valid(s):
    stack = []
    for c in s:
        if c in PAIRS:
            if not stack or stack.pop() != PAIRS[c]:
                return False
        else:
            stack.append(c)
    return not stack


print("YES" if valid(sys.stdin.readline().strip()) else "NO")
