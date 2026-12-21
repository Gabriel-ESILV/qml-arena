"""Importing a CSV into the "Draw your data" arena (docs/csv-data.js): delimiters, quotes, headers, decimal commas,
the choice of columns and classes, the rescaling to the pad and the cap of 260 points."""
import json
import os
import shutil
import subprocess

import pytest

DOCS = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "docs"))
NODE = shutil.which("node")
pytestmark = pytest.mark.skipif(NODE is None, reason="node not installed")


def run(body, text):
    js = f"const C = require({json.dumps(os.path.join(DOCS, 'csv-data.js'))}); const text = require('fs').readFileSync(0, 'utf8');" + body
    return json.loads(subprocess.run([NODE, "-e", js], input=text, capture_output=True, text=True, check=True).stdout)


def load(text):
    return run("const t = C.table(text), g = C.guess(t); console.log(JSON.stringify({t, g, b: g && C.build(t, g)}));", text)


def test_parse_quotes_crlf_bom_and_delimiters():
    got = run("console.log(JSON.stringify([C.parse(text)]))", '\ufeffname,"note, with comma",v\r\n"a ""b""",x,1\r\n\r\nc,y,2\r\n')[0]
    assert got["delim"] == "," and got["rows"] == [["name", "note, with comma", "v"], ['a "b"', "x", "1"], ["c", "y", "2"]]
    assert run("console.log(JSON.stringify(C.parse(text).delim))", "a;b;c\n1;2;3\n") == ";"
    assert run("console.log(JSON.stringify(C.parse(text).delim))", "a\tb\tc\n1\t2\t3\n") == "\t"


def test_iris_like_file_keeps_the_two_most_frequent_classes():
    rows = ["sepal_length,sepal_width,petal_length,species"]
    rows += [f"{5 + i / 10},{3 + i / 20},{1.4},setosa" for i in range(10)]
    rows += [f"{6 + i / 10},{2.5 + i / 20},{4.5},versicolor" for i in range(10)]
    rows += [f"{7},{3},{6},virginica" for _ in range(3)]
    r = load("\n".join(rows) + "\n")
    assert r["t"]["header"] == ["sepal_length", "sepal_width", "petal_length", "species"]
    assert r["g"] == {"x": 0, "y": 1, "label": 3}
    b = r["b"]
    assert b["classes"] == ["setosa", "versicolor"] and b["other"] == ["virginica"] and b["otherRows"] == 3
    assert b["counts"] == [10, 10] and len(b["points"]) == 20
    xs, ys = [p[0] for p in b["points"]], [p[1] for p in b["points"]]
    assert min(xs) == pytest.approx(-0.95) and max(xs) == pytest.approx(0.95) and min(ys) == pytest.approx(-0.95)
    assert all(p[2] == 1 for p in b["points"][:10]) and all(p[2] == -1 for p in b["points"][10:])


def test_french_spreadsheet_with_decimal_commas_and_numeric_labels():
    text = "x;y;classe\n" + "".join(f"{i},5;{i % 3},25;{i % 2}\n" for i in range(12))
    r = load(text)
    assert r["g"] == {"x": 0, "y": 1, "label": 2} and len(r["b"]["points"]) == 12
    assert sorted(r["b"]["classes"]) == ["0", "1"]


def test_no_header_and_missing_values():
    rows = [f"{i},{(i * 7) % 11},{'ab'[i % 2]}" for i in range(2, 22)]
    rows[3], rows[5] = "5,,b", "x,8,a"
    r = load("\n".join(rows) + "\n")
    assert r["t"]["header"] == ["#1", "#2", "#3"] and r["b"]["missing"] == 2 and len(r["b"]["points"]) == 18


def test_files_that_cannot_be_used():
    assert load("a,b\n1,2\n3,4\n")["g"] is None                       # no class column
    assert load("name,city\nAnn,Paris\nBob,Lyon\n")["g"] is None      # nothing numeric
    r = run("const t = C.table(text); console.log(JSON.stringify(C.build(t, {x: 0, y: 1, label: 2})))", "x,y,c\n1,2,a\n3,4,a\n")
    assert r["error"] == "oneClass"
    assert load("")["g"] is None


def test_large_files_are_sampled_to_the_pad_limit_keeping_class_shares():
    text = "x,y,c\n" + "".join(f"{i % 97},{i % 89},{'a' if i % 4 else 'b'}\n" for i in range(2000))
    b = load(text)["b"]
    assert len(b["points"]) <= 260 and b["sampledFrom"] == 2000
    assert b["classes"] == ["b", "a"]                                 # order of first appearance
    assert b["counts"][0] == pytest.approx(65, abs=2) and b["counts"][1] == pytest.approx(195, abs=2)
    again = load(text)["b"]
    assert again["points"] == b["points"]                             # the same file always gives the same points


def test_a_row_number_is_not_a_feature():
    r = load("id,a,b,c\n" + "".join(f"{i + 1},{i * 3 % 7},{i * 5 % 9},{'xy'[i % 2]}\n" for i in range(10)))
    assert r["g"] == {"x": 1, "y": 2, "label": 3}


def test_example_file_shipped_with_the_site():
    for path in ("data/example-blobs.csv",):
        r = load(open(os.path.join(DOCS, path), encoding="utf-8").read())
        assert r["g"] == {"x": 1, "y": 2, "label": 3} and r["b"]["counts"] == [60, 60], path
