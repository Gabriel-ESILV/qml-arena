"""Template: copy this folder to submissions/<your-model>/ and edit it."""
from sklearn.base import BaseEstimator, ClassifierMixin

META = {
    "name": "My model",
    "author": "Your name or GitHub handle",
    "family": "quantum",          # "quantum", "classical" or "hybrid"
    "description": "One or two sentences: what the model is and why it might work.",
    "url": "",                    # optional: paper, repo, blog post
}


class MyModel(BaseEstimator, ClassifierMixin):
    def fit(self, X, y):
        # X: (n_samples, n_features), features in [0, pi]; y: labels in {0, 1}
        ...
        return self

    def predict(self, X):
        ...


def make_model(n_features):
    """Return a fresh, unfitted model. Called once per fold."""
    return MyModel()


def n_params(model):
    """Optional: number of trainable parameters after fit (None if not meaningful)."""
    return None
