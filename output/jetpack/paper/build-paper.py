"""Build and inspect the anonymous v7 manuscript. Does not create archives."""
import argparse
import re
import subprocess
from pathlib import Path
import pymupdf

book = Path(__file__).resolve().parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--check-only", action="store_true", help="inspect the existing main.pdf")
parser.add_argument("--verify-tests", action="store_true", help="also run the adjacent 3D project's Node tests")
args = parser.parse_args()

if args.verify_tests:
    root = book.parents[2]
    result = subprocess.run(
        ["node", "--test", "--test-reporter=tap", "tests/*.test.js"],
        cwd=root, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8",
    )
    summary = dict(re.findall(r"^# (tests|pass|fail) (\d+)$", result.stdout, re.M))
    print("Node tests", summary)
    if result.returncode or summary != {"tests":"40", "pass":"40", "fail":"0"}:
        print(result.stdout[-1400:])
        raise SystemExit("Check the manuscript's reported test counts before releasing it.")

if not args.check_only:
    tex = ["xelatex", "-interaction=nonstopmode", "-halt-on-error"]
    draft = [*tex, "-no-pdf", "main.tex"]
    with (book/"run.log").open("wb") as log:
        for command in (draft, ["bibtex","main"], draft, [*tex,"main.tex"]):
            subprocess.run(command, cwd=book, stdout=log, stderr=subprocess.STDOUT, check=True)

log = (book/"main.log").read_text("utf-8",errors="replace")
for problem in ("Overfull", "Missing character:", "undefined references", "undefined citations",
                "Package natbib Warning:", "LaTeX Warning:"):
    assert problem not in log, problem
proof = book/"proof"
proof.mkdir(exist_ok=True)
with pymupdf.open(book/"main.pdf") as doc:
    assert len(doc)==7
    assert doc.metadata.get("title")=="云游鼋头渚" and not doc.metadata.get("author")
    text = "".join(page.get_text() for page in doc)
    compact = re.sub(r"\s+","",text)
    for token in ("摘要", "关键词", "图9", "表4", "参考文献", "870", "220", "16872", "793",
                  "40", "喷气背包", "逆向运动学", "飞行与姿态", "地理与景观", "七桅帆船", "模拟定位", "1137.22"):
        assert token in compact, token
    assert not re.search(r"localhost|127\.0\.0\.1|[a-z]:[\\/]|codex-clipboard|\?\?", text+str(doc.metadata), re.I)
    urls={l["uri"] for page in doc for l in page.get_links() if "uri" in l}
    assert len(urls)>=13
    for route in ("chun","qwfc"):
        assert f"http://www.ytz.com.cn/{route}.html" in urls
    for page in doc:
        assert abs(page.rect.height-841.89)<.5 and abs(page.rect.width-595.28)<.5
        blocks=[b for b in page.get_text("blocks") if b[6]==0]
        for b in blocks:
            assert b[0]>=0 and b[1]>=0 and b[2]<page.rect.width+1 and b[3]<page.rect.height+1
        body=[b for b in blocks if b[1]>47 and b[3]<798]
        print("page",page.number+1,"text bottom (mm)",round(max(b[3] for b in body)*25.4/72,1))
        page.get_pixmap(matrix=pymupdf.Matrix(1.4,1.4), alpha=False).save(proof/f"p{page.number+1}.png")
    print("Verified",len(doc),"pages,",len(urls),"reference URLs")
