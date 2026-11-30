import sys
sys.stdout.reconfigure(encoding="utf-8")
p = r"D:\YINJIA-main\deploy\部署台账.md"
t = open(p, encoding="utf-8").read()
start = t.find("### 附:服务器测试库同步")
assert start > 0, "没找到附注块"
end = t.find("## 部署 #78", start)
assert end > start, "没找到 #78 标题"
block = t[start:end].rstrip("\n")
t = t[:start] + t[end:]                      # 先摘出来(去掉它原来所在的 #77 尾部)
block = block.replace("### 附:服务器测试库同步(2026-11-30 14:52,用户在 #78 之后追加要求)",
                      "## 测试库同步(2026-11-30 14:52,紧随部署 #78 之后的追加要求)")
t = t.rstrip("\n") + "\n\n---\n\n" + block + "\n"
open(p, "w", encoding="utf-8", newline="\n").write(t)
print("[ok] 附注已挪到文件末尾并升级为独立小节")
