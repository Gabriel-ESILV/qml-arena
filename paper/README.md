# Preprint draft: “Locality decides”

When do quantum kernels keep their advantage on quantum data as qubits grow? Draft, not peer reviewed.

- PDF: [docs/paper/qml-arena-locality-draft.pdf](../docs/paper/qml-arena-locality-draft.pdf) (also on the [website](https://gabriel-esilv.github.io/qml-arena/paper/qml-arena-locality-draft.pdf))
- Data: `results/kernel_study.csv`, `results/kernel_curve.csv`, `results/kernel_curve_local.csv`
- Rebuild:
  ```bash
  python -m qarena.kernel_study                 # 5-fold comparison + concentration (4–12 qubits)
  python -m qarena.kernel_study --curve         # learning curves, global teacher
  python -m qarena.kernel_study --curve --local # learning curves, local control
  python paper/make_figures.py
  cd paper && pdflatex main && bibtex main && pdflatex main && pdflatex main
  ```
