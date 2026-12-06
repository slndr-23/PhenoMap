import forest from './phenologyForest.json';
import type { PhenologyFeatures } from './phenologyInputs';

export function predictPhenology(features: PhenologyFeatures) {
  // scikit-learn compares float32 inputs against the stored tree thresholds.
  const inputs = features.map(Math.fround);
  const scores = forest.classes.map(() => 0);

  for (const tree of forest.trees) {
    let node = tree[0];
    while (node.probabilities === undefined) {
      node = tree[inputs[node.feature] <= node.threshold ? node.left : node.right];
    }
    node.probabilities.forEach((value, index) => { scores[index] += value; });
  }

  const best = scores.indexOf(Math.max(...scores));
  return { stage: forest.classes[best], probabilities: scores.map((score) => score / forest.trees.length) };
}
