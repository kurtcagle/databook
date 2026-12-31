# Installation

There are two command-line tools, one for Node.js and one for Python. They take the same commands and give the same answers, so install the one that suits you. Five commands are in the Node.js one only: `process`, `transform`, `prompt`, `shacl2sparql` and `index`. The MCP server comes with the Python one.

> **Check the name on npm.** The packages called `databook` and `databook-cli` there are other people's, and have nothing to do with this one. This one is `databook-rdf`. On PyPI it is `databook`.

## Node.js

Needs Node.js 18 or later. It is tested on 20 and 22.

```bash
npm install -g databook-rdf
databook --version
```

If you had version 1 from a copy of the repository, run `npm unlink -g databook-cli` first. Otherwise npm stops, because a command called `databook` is there already.

If every `npm` command on Ubuntu stops with `Cannot find module '/usr/share/node_modules/glob/dist/cjs/src/index.js'`, the fault is in Ubuntu's own npm package. Node.js itself is fine. Install npm's own version beside it:

```bash
mkdir -p /tmp/npm-fix
curl -fsSL https://registry.npmjs.org/npm/-/npm-11.21.3.tgz | tar xz -C /tmp/npm-fix
sudo node /tmp/npm-fix/package/bin/npm-cli.js install -g --prefix /usr/local npm@11.21.3
hash -r
npm --version                   # 11.21.3
```

Leave out `sudo` if you are root, as you are in Ubuntu inside Termux. This npm needs Node.js 20.17 or later in version 20, or 22.9 or later.

To use the library in a project of your own, run `npm install databook-rdf` in it. [DataBooks in a web page](web-apps.md) shows what is in it.

## Python

Needs Python 3.10 or later. Use a virtual environment, so that nothing else on your computer changes:

```bash
python -m venv .venv
. .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install 'databook[validate]'
databook --version
```

| Install | What you get |
| --- | --- |
| `databook` | The library and the command-line tool |
| `databook[validate]` | The same, with pySHACL for `databook validate` |
| `databook[mcp]` | All of that, and [the MCP server](mcp-server.md) |

## Android

Use Ubuntu inside [Termux](https://termux.dev). In Termux itself, `pip install databook` fails, because pyoxigraph, which `databook` needs, has no package for Android. It has one for Linux on the same processor, and Ubuntu can use that.

In Termux:

```bash
pkg install proot-distro
proot-distro install ubuntu
proot-distro login ubuntu
```

Then in Ubuntu:

```bash
apt update && apt install python3-venv
python3 -m venv ~/databook-env
. ~/databook-env/bin/activate
pip install 'databook[validate]'
```

After a restart, only `proot-distro login ubuntu` and the line that ends in `activate` are needed.

Ubuntu has no browser there, so `databook view` can't open its page. Write the page to a folder and serve it to the browser on the same device:

```bash
mkdir -p pages
databook view notes.databook.md -o pages/notes.html
python3 -m http.server 8000 --bind 127.0.0.1 --directory pages
```

Then open `http://localhost:8000/notes.html` in Chrome. Ctrl+C stops the server.

The Node.js tool installs in Ubuntu too. If npm crashes there, see [Node.js](#nodejs) above.

The Python install has been tried on an Android tablet. If a step fails for you, please [open an issue](https://github.com/kurtcagle/databook/issues).

## From a copy of the repository

For a change that is not released yet, or to work on the tools:

```bash
git clone https://github.com/kurtcagle/databook.git
cd databook
npm install && npm link                  # Node.js
pip install './python[validate]'         # Python, in a virtual environment
```

To use the Node.js one without `npm link`, run `node bin/databook.js` in place of `databook`.

## Both at once

Both tools install a command called `databook`, and the first one on your `PATH` runs. `python -m databook` always runs the Python one.

## Optional tools

| Tool | Needed for | How it is found |
| --- | --- | --- |
| [Apache Jena](https://jena.apache.org) | `validate` with RDF 1.2, and `process` | `JENA_HOME`, or `shacl` on the `PATH`. `process` uses [`processors.toml`](configuration.md#tools-for-process) |
| [pySHACL](https://github.com/RDFLib/pySHACL) | `validate`, when Jena is not there | Python: the `validate` extra. Node.js: `pyshacl` on the `PATH` |
| [Saxon-HE](https://www.saxonica.com) | `transform` with XSLT 2 or 3 | `SAXON_JAR`, or `saxon` on the `PATH` |
| xsltproc | `transform` with XSLT 1 | on the `PATH` |

pySHACL reads RDF 1.1 only. Shapes or data in RDF 1.2 need Jena.

Everything else works without them. That includes queries over a DataBook's own data, conversion between RDF formats, and RDF 1.2.

## Try it

In a copy of the repository, which has the examples:

```bash
databook head examples/minimal.databook.md
databook to-rdf examples/minimal.databook.md
databook view examples/harbour-weather.databook.md
```

Next, [name your servers](configuration.md), if you use any.

## Update or remove

| | Node.js | Python |
| --- | --- | --- |
| Update | `npm install -g databook-rdf@latest` | `pip install --upgrade 'databook[validate]'` |
| Remove | `npm uninstall -g databook-rdf` | `pip uninstall databook` |
| Update a copy of the repository | `git pull`, then `npm install` | `git pull`, then `pip install --upgrade './python[validate]'` |
| Remove a linked copy | `npm unlink -g databook-cli` | `pip uninstall databook` |
