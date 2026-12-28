"""Check conditional node ownership across combinations of Jai syntax."""

from itertools import product
from pathlib import Path
import subprocess
import tempfile
import xml.etree.ElementTree as ET


def examples():
    contexts = (
        "v := %s;", "K :: %s;", "v = %s;", "return %s;", "use(%s);",
        "v := (%s);", "v := xx %s;", "v := cast(int) %s;", "%s;",
    )
    branches = (
        "ready then a + 1 else b",
        "ready a + 1 else b",
        "ready { a; } else { b; }",
        "n == { case 1; a; case; b; }",
        "#complete n == { case 1; a; case; b; }",
    )
    for keyword, branch, context in product(("ifx", "#ifx"), branches, contexts):
        yield context % (keyword + " " + branch), (keyword,)

    for keywords in product(("if", "#if", "ifx", "#ifx"), repeat=3):
        body = "return;"
        for keyword in reversed(keywords):
            body = f"{keyword} #complete x == {{ case .A; {body} case .B; return; }}"
        yield body, keywords


def check(proc, source, keywords):
    tags = {"if": "if_case_statement", "#if": "static_if_case_statement",
            "ifx": "ifx_expression", "#ifx": "ifx_expression"}
    nodes = [n for n in proc.iter() if n.tag in tags.values()]
    assert [n.tag for n in nodes] == [tags[k] for k in keywords], source
    for i, node in enumerate(nodes):
        assert node.find("*[@field='condition']") is not None, source
        directives = [d.text for d in node.findall("compiler_directive")]
        assert (keywords[i] in directives) == keywords[i].startswith("#"), source
        assert ("#complete" in directives) == ("#complete" in source), source
        if "case " in source:
            cases = node.findall("switch_case")
            assert len(cases) == 2, source
            if i + 1 < len(nodes):
                assert nodes[i + 1] in cases[0].iter(), source
        else:
            tag = "binary_expression" if "+" in source else "block"
            assert node.find(f"{tag}[@field='consequence']") is not None, source
            assert node.find("*[@field='alternative']") is not None, source


def main():
    samples = list(examples())
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "conditionals.jai"
        path.write_text("".join(f"f{i} :: () {{ {s} }}\n" for i, (s, _) in enumerate(samples)))
        result = subprocess.run(
            ["tree-sitter", "parse", "--rebuild", "--xml", str(path)],
            cwd=Path(__file__).resolve().parents[1], stdout=subprocess.PIPE, check=True,
        )
    procs = ET.fromstring(result.stdout).findall(".//source_file/procedure_declaration")
    assert len(procs) == len(samples), (len(procs), len(samples))
    for proc, (source, keywords) in zip(procs, samples):
        check(proc, source, keywords)
    print(f"Checked {len(samples)} conditional trees")


if __name__ == "__main__":
    main()
