import sys


def main():
    data = sys.stdin.buffer.read().split()
    n, target = int(data[0]), int(data[1])
    seen = {}
    for i, x in enumerate(map(int, data[2 : 2 + n])):
        j = seen.get(target - x)
        if j is not None:
            print(j, i)
            return
        seen.setdefault(x, i)


main()
