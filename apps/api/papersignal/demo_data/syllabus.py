"""Synthetic demonstration syllabus (fictional institution, fictional subject code).

Used only for the public demo and the labelled evaluation set. Two syllabus versions
model a real-world revision: R2017 (papers 2017-2020) and R2021 (papers 2021-2024).
Question variants are written to exercise semantic matching: the same concept is asked
with different command verbs and wording.
"""
from __future__ import annotations

# topic: key, name, keywords, hours, prerequisites, versions, base weight, trend (+ rising, - falling)
# variants: (marks_band, intent, text)   marks_band: S = 2-mark, L = 13/15-mark, H = half (6-8 marks)
UNITS = [
    {
        "title": "Unit I — Foundations of Neural Networks",
        "topics": [
            {
                "key": "perceptron", "name": "Perceptron and MLP", "hours": 2.5, "prereq": [],
                "keywords": ["perceptron", "multilayer perceptron", "mlp", "linear separability", "xor", "neuron"],
                "weight": 1.0, "trend": 0,
                "variants": [
                    ("S", "define", "Define a perceptron."),
                    ("S", "explain", "Why can a single perceptron not solve the XOR problem?"),
                    ("S", "define", "What is linear separability?"),
                    ("H", "explain", "Explain the perceptron learning rule with an example."),
                    ("L", "explain", "Explain the architecture of a multilayer perceptron and how it overcomes the limitations of a single neuron."),
                    ("L", "illustrate", "With a neat diagram, illustrate how a multilayer perceptron solves the XOR problem."),
                ],
            },
            {
                "key": "activation", "name": "Activation functions", "hours": 1.5, "prereq": ["perceptron"],
                "keywords": ["activation function", "relu", "sigmoid", "tanh", "softmax", "leaky relu", "non-linearity"],
                "weight": 1.3, "trend": 0,
                "variants": [
                    ("S", "define", "Define an activation function."),
                    ("S", "compare", "Differentiate between sigmoid and ReLU activation."),
                    ("S", "explain", "Why is non-linearity required in a neural network?"),
                    ("H", "compare", "Compare sigmoid, tanh and ReLU activation functions with their graphs."),
                    ("L", "analyse", "Analyse the role of activation functions in deep networks and discuss the dying ReLU problem."),
                ],
            },
            {
                "key": "backprop", "name": "Backpropagation", "hours": 3.0, "prereq": ["perceptron", "activation"],
                "keywords": ["backpropagation", "chain rule", "error gradient", "backward pass", "delta rule"],
                "weight": 1.6, "trend": 0,
                "variants": [
                    ("S", "define", "What is backpropagation?"),
                    ("S", "explain", "State the role of the chain rule in training neural networks."),
                    ("H", "derive", "Derive the weight update rule for the output layer using the chain rule."),
                    ("L", "derive", "Derive the backpropagation algorithm for a two-layer neural network."),
                    ("L", "explain", "Explain the backpropagation algorithm step by step with a worked numerical example."),
                    ("L", "explain", "Describe how error gradients flow backward through a multilayer network during training."),
                ],
            },
            {
                "key": "optimisers", "name": "Gradient descent and optimisers", "hours": 2.5, "prereq": ["backprop"],
                "keywords": ["gradient descent", "stochastic gradient descent", "sgd", "momentum", "adam", "rmsprop", "learning rate", "optimizer", "optimiser"],
                "weight": 1.3, "trend": 0,
                "variants": [
                    ("S", "define", "Define learning rate."),
                    ("S", "compare", "Differentiate batch and stochastic gradient descent."),
                    ("H", "explain", "Explain momentum-based gradient descent."),
                    ("L", "compare", "Compare SGD, momentum, RMSProp and Adam optimisers."),
                    ("L", "explain", "Explain how the Adam optimizer adapts the learning rate for each parameter."),
                ],
            },
            {
                "key": "loss", "name": "Loss functions", "hours": 1.5, "prereq": ["perceptron"],
                "keywords": ["loss function", "cross-entropy", "mean squared error", "mse", "hinge loss", "cost function"],
                "weight": 0.8, "trend": 0,
                "variants": [
                    ("S", "define", "Define cross-entropy loss."),
                    ("S", "explain", "When is mean squared error preferred as a loss function?"),
                    ("H", "compare", "Compare mean squared error and cross-entropy as cost functions for classification."),
                ],
            },
        ],
    },
    {
        "title": "Unit II — Training Deep Networks",
        "topics": [
            {
                "key": "regularisation", "name": "Regularisation and dropout", "hours": 2.5, "prereq": ["backprop"],
                "keywords": ["regularization", "regularisation", "dropout", "overfitting", "l2", "weight decay", "early stopping", "data augmentation"],
                "weight": 1.5, "trend": 0,
                "variants": [
                    ("S", "define", "What is overfitting?"),
                    ("S", "define", "Define dropout."),
                    ("S", "explain", "How does early stopping prevent overfitting?"),
                    ("H", "explain", "Explain L1 and L2 regularization."),
                    ("L", "explain", "Explain dropout as a regularization technique and how it is applied at training and test time."),
                    ("L", "evaluate", "Evaluate different regularisation strategies used to reduce overfitting in deep networks."),
                ],
            },
            {
                "key": "batchnorm", "name": "Batch normalisation", "hours": 1.5, "prereq": ["backprop"],
                "keywords": ["batch normalization", "batch normalisation", "internal covariate shift", "layer normalization"],
                "weight": 1.0, "trend": 1,
                "variants": [
                    ("S", "define", "What is internal covariate shift?"),
                    ("S", "define", "Define batch normalization."),
                    ("H", "explain", "Explain the batch normalization transform and its learnable parameters."),
                    ("L", "explain", "Describe batch normalisation and discuss why it accelerates training of deep networks."),
                ],
            },
            {
                "key": "vanishing", "name": "Vanishing gradients and initialisation", "hours": 2.0, "prereq": ["backprop", "activation"],
                "keywords": ["vanishing gradient", "exploding gradient", "weight initialization", "xavier", "he initialization", "gradient clipping"],
                "weight": 1.3, "trend": 0,
                "variants": [
                    ("S", "define", "What is the vanishing gradient problem?"),
                    ("S", "define", "What is gradient clipping?"),
                    ("H", "explain", "Explain Xavier and He weight initialization schemes."),
                    ("L", "explain", "Explain the vanishing and exploding gradient problems and the techniques used to mitigate them."),
                ],
            },
            {
                "key": "hyperparams", "name": "Hyperparameter tuning", "hours": 1.5, "prereq": ["optimisers"],
                "keywords": ["hyperparameter", "grid search", "random search", "validation set", "cross-validation"],
                "weight": 0.6, "trend": 0,
                "variants": [
                    ("S", "define", "Define a hyperparameter."),
                    ("S", "compare", "Distinguish between grid search and random search."),
                    ("H", "explain", "Explain the role of the validation set in hyperparameter tuning."),
                ],
            },
        ],
    },
    {
        "title": "Unit III — Convolutional Neural Networks",
        "topics": [
            {
                "key": "convolution", "name": "Convolution and pooling", "hours": 2.5, "prereq": ["perceptron"],
                "keywords": ["convolution", "kernel", "filter", "stride", "padding", "pooling", "max pooling", "feature map", "receptive field"],
                "weight": 1.6, "trend": 0,
                "variants": [
                    ("S", "define", "What is a feature map?"),
                    ("S", "define", "Define stride and padding in convolution."),
                    ("S", "explain", "What is the purpose of pooling?"),
                    ("H", "apply", "Compute the output size of a convolution layer for a 32x32 input, 5x5 kernel, stride 1 and no padding."),
                    ("L", "explain", "Explain the convolution operation, padding, stride and pooling in a convolutional neural network."),
                    ("L", "explain", "Describe the components of a convolutional layer and how feature maps are produced."),
                ],
            },
            {
                "key": "cnn_arch", "name": "Classic CNN architectures", "hours": 2.5, "prereq": ["convolution"],
                "keywords": ["lenet", "alexnet", "vgg", "inception", "googlenet", "cnn architecture"],
                "weight": 1.1, "trend": -1,
                "variants": [
                    ("S", "explain", "What is the key idea behind the Inception module?"),
                    ("S", "define", "List the main features of AlexNet."),
                    ("L", "compare", "Compare LeNet, AlexNet and VGG architectures."),
                    ("L", "explain", "Explain the VGG architecture and the effect of using small convolution filters."),
                ],
            },
            {
                "key": "resnet", "name": "Residual networks", "hours": 2.0, "prereq": ["convolution", "vanishing"],
                "keywords": ["resnet", "residual", "skip connection", "shortcut connection", "degradation", "identity mapping", "residual learning"],
                "weight": 1.7, "trend": 1,
                "variants": [
                    ("S", "define", "What is a skip connection?"),
                    ("S", "define", "Define the degradation problem in deep networks."),
                    ("H", "explain", "Explain identity mapping in residual blocks."),
                    ("L", "explain", "Explain residual network architecture with a neat diagram."),
                    ("L", "explain", "Describe skip connections in ResNet and why they ease optimisation."),
                    ("L", "analyse", "Discuss how residual learning addresses the degradation problem in very deep networks."),
                ],
            },
            {
                "key": "transfer", "name": "Transfer learning", "hours": 1.5, "prereq": ["cnn_arch"],
                "keywords": ["transfer learning", "fine-tuning", "fine tuning", "pretrained", "feature extraction", "imagenet"],
                "weight": 1.0, "trend": 1,
                "variants": [
                    ("S", "define", "Define transfer learning."),
                    ("S", "compare", "Differentiate fine-tuning from feature extraction."),
                    ("L", "apply", "Explain how a pretrained network can be fine-tuned for a medical image classification task."),
                    ("L", "design", "Design a transfer learning pipeline for classifying plant leaf diseases with a small dataset."),
                ],
            },
            {
                "key": "detection", "name": "Object detection", "hours": 3.0, "prereq": ["convolution", "transfer"], "since": 2021,
                "keywords": ["object detection", "yolo", "r-cnn", "faster r-cnn", "bounding box", "anchor box", "non-maximum suppression", "iou"],
                "weight": 1.4, "trend": 1,
                "variants": [
                    ("S", "define", "What is intersection over union?"),
                    ("S", "define", "What is non-maximum suppression?"),
                    ("L", "compare", "Compare two-stage detectors such as Faster R-CNN with single-stage detectors such as YOLO."),
                    ("L", "explain", "Explain the YOLO object detection approach with a neat sketch."),
                ],
            },
        ],
    },
    {
        "title": "Unit IV — Sequence Models",
        "topics": [
            {
                "key": "rnn", "name": "Recurrent neural networks", "hours": 2.0, "prereq": ["backprop"],
                "keywords": ["recurrent neural network", "rnn", "backpropagation through time", "bptt", "hidden state", "sequence"],
                "weight": 1.3, "trend": -1,
                "variants": [
                    ("S", "define", "What is backpropagation through time?"),
                    ("S", "explain", "Why are recurrent networks suited to sequential data?"),
                    ("L", "explain", "Explain the architecture of a recurrent neural network and the process of backpropagation through time."),
                ],
            },
            {
                "key": "lstm", "name": "LSTM and GRU", "hours": 2.5, "prereq": ["rnn", "vanishing"],
                "keywords": ["lstm", "long short-term memory", "gru", "gated recurrent unit", "forget gate", "cell state", "gates"],
                "weight": 1.6, "trend": 0,
                "variants": [
                    ("S", "define", "What is the role of the forget gate in an LSTM?"),
                    ("S", "compare", "Differentiate LSTM and GRU."),
                    ("L", "explain", "Explain the LSTM cell with its gates and cell state."),
                    ("L", "illustrate", "With a neat diagram, describe how an LSTM overcomes the vanishing gradient problem in RNNs."),
                    ("L", "compare", "Compare LSTM and GRU architectures and discuss when each is preferred."),
                ],
            },
            {
                "key": "attention", "name": "Attention mechanism", "hours": 2.0, "prereq": ["lstm"],
                "keywords": ["attention", "attention mechanism", "encoder-decoder", "seq2seq", "alignment", "context vector"],
                "weight": 1.0, "trend": 1,
                "variants": [
                    ("S", "define", "What is a context vector?"),
                    ("S", "explain", "Why was attention introduced in encoder-decoder models?"),
                    ("L", "explain", "Explain the attention mechanism in encoder-decoder sequence models."),
                ],
            },
            {
                "key": "transformer", "name": "Transformers", "hours": 3.0, "prereq": ["attention"], "since": 2021,
                "keywords": ["transformer", "self-attention", "multi-head attention", "positional encoding", "bert", "query key value"],
                "weight": 1.8, "trend": 2,
                "variants": [
                    ("S", "define", "What is positional encoding?"),
                    ("S", "define", "Define self-attention."),
                    ("L", "explain", "Explain the transformer architecture with a neat diagram."),
                    ("L", "explain", "Describe multi-head self-attention and the roles of query, key and value."),
                    ("L", "compare", "Compare transformers with recurrent networks for sequence modelling."),
                ],
            },
            {
                "key": "embeddings", "name": "Word embeddings", "hours": 1.5, "prereq": ["perceptron"],
                "keywords": ["word embedding", "word2vec", "skip-gram", "cbow", "glove", "distributed representation"],
                "weight": 0.9, "trend": 0,
                "variants": [
                    ("S", "define", "Define word embedding."),
                    ("S", "compare", "Differentiate CBOW and skip-gram."),
                    ("L", "explain", "Explain the word2vec model and its training objective."),
                ],
            },
        ],
    },
    {
        "title": "Unit V — Generative and Unsupervised Models",
        "topics": [
            {
                "key": "autoencoder", "name": "Autoencoders", "hours": 2.0, "prereq": ["backprop"],
                "keywords": ["autoencoder", "encoder", "decoder", "bottleneck", "denoising autoencoder", "sparse autoencoder", "latent representation"],
                "weight": 1.3, "trend": 0,
                "variants": [
                    ("S", "define", "What is an autoencoder?"),
                    ("S", "explain", "What is the purpose of the bottleneck layer in an autoencoder?"),
                    ("L", "explain", "Explain denoising and sparse autoencoders with suitable diagrams."),
                    ("L", "apply", "Explain how an autoencoder can be applied to anomaly detection."),
                ],
            },
            {
                "key": "gan", "name": "Generative adversarial networks", "hours": 2.5, "prereq": ["backprop"],
                "keywords": ["gan", "generative adversarial", "generator", "discriminator", "mode collapse", "adversarial training", "minimax"],
                "weight": 1.6, "trend": 1,
                "variants": [
                    ("S", "define", "What is mode collapse?"),
                    ("S", "explain", "State the roles of the generator and the discriminator."),
                    ("L", "explain", "Explain the architecture and training procedure of a generative adversarial network."),
                    ("L", "analyse", "Discuss the minimax objective of GANs and the challenges in training them."),
                    ("L", "design", "Design a GAN-based system for generating synthetic handwritten digits and explain its evaluation."),
                ],
            },
            {
                "key": "vae", "name": "Variational autoencoders", "hours": 2.5, "prereq": ["autoencoder"],
                "keywords": ["variational autoencoder", "vae", "kl divergence", "reparameterization", "latent space", "evidence lower bound"],
                "weight": 1.0, "trend": 1,
                "variants": [
                    ("S", "define", "What is the reparameterization trick?"),
                    ("S", "compare", "How does a VAE differ from a standard autoencoder?"),
                    ("L", "explain", "Explain the variational autoencoder and the role of KL divergence in its loss."),
                ],
            },
            {
                "key": "rbm", "name": "Restricted Boltzmann machines", "hours": 2.0, "prereq": ["perceptron"], "until": 2020,
                "keywords": ["restricted boltzmann machine", "rbm", "deep belief network", "contrastive divergence", "energy-based"],
                "weight": 1.2, "trend": -2,
                "variants": [
                    ("S", "define", "What is a restricted Boltzmann machine?"),
                    ("S", "define", "What is contrastive divergence?"),
                    ("L", "explain", "Explain restricted Boltzmann machines and how they are trained using contrastive divergence."),
                    ("L", "explain", "Describe the structure of a deep belief network."),
                ],
            },
        ],
    },
]

SUBJECT = {
    "name": "Deep Learning",
    "code": "PS4301",
    "institution": "Northbridge Institute of Technology (fictional)",
    "programme": "B.E. Computer Science and Engineering",
}


def syllabus_versions() -> list[dict]:
    """Two official syllabus versions in the shape the API accepts."""
    out = []
    for label, year, include in (
        ("R2017", 2017, lambda t: t.get("since", 0) <= 2017),
        ("R2021", 2021, lambda t: t.get("until", 9999) >= 2021),
    ):
        units = []
        for u in UNITS:
            topics = [
                {"name": t["name"], "key": t["key"], "keywords": t["keywords"], "hours": t["hours"], "prerequisites": t["prereq"]}
                for t in u["topics"]
                if include(t)
            ]
            units.append({"title": u["title"], "topics": topics})
        out.append({"label": label, "effective_year": year, "units": units})
    return out
