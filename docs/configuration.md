# Configuration

Nothing here is needed for work on files. It is for commands that talk to a triplestore or to HolonBridge, and for `process`.

## Which server a command uses

For a triplestore, in this order:

1. `--endpoint URL`
2. `--server NAME`, from the file below
3. `--dataset NAME`, short for `http://localhost:3030/NAME/sparql`
4. the default endpoint, if you have set one
5. `http://localhost:3030/ds/sparql`

For HolonBridge: `--endpoint`, then `--server`, then `DATABOOK_BRIDGE_ENDPOINT`.

## Named servers and bridges

Put them in a file called `processors.toml`. The first of these that exists is used:

1. the file that `DATABOOK_PROCESSORS` names
2. `processors.toml` in the folder you are in
3. `.databook/processors.toml` in your home folder

```toml
[servers.local]
endpoint = "http://localhost:3030/ds/sparql"

[servers.library]
endpoint = "https://store.example.org/library/sparql"
gsp      = "https://store.example.org/library/data"

[bridges.home]
endpoint = "https://bridge.example.org"
auth_env = "HOME_BRIDGE_TOKEN"
dataset  = "notes"
```

Then `databook push notes.databook.md --server library`, or `databook store notes.databook.md --server home --graph urn:example:notes`. `--server list` shows the names.

`gsp` is the address for loading whole graphs. It is worked out for Fuseki, GraphDB and RDF4J, so give it for other stores only.

## Defaults and sign-in by address

A second file with the same name, in other folders, holds a default endpoint and credentials that go with an address. Both of these are read, and the second wins:

1. `.config/databook/processors.toml` in your home folder
2. `.databook/processors.toml` in the folder you are in

```toml
[default_endpoint]
sparql      = "http://localhost:3030/ds/sparql"
named_graph = "urn:x-arq:DefaultGraph"     # optional: where push and pull work

[endpoints."https://store.example.org"]
auth_env = "STORE_AUTH"
```

An `[endpoints."…"]` entry holds for every address that begins with it.

## Credentials

| For | In this order |
| --- | --- |
| A triplestore | `--auth`, the named server's `auth` or `auth_env`, `DATABOOK_FUSEKI_AUTH`, the `[endpoints]` entry |
| HolonBridge | `--auth`, the bridge's `auth` or `auth_env`, `DATABOOK_BRIDGE_AUTH` |

A credential is `Basic BASE64` or `Bearer TOKEN`. A bare one is sent as Basic to a triplestore, and as Bearer to HolonBridge.

`auth_env` names an environment variable, so the credential itself stays out of the file. It works in `[servers]`, `[bridges]` and `[endpoints]`. Don't commit a `processors.toml` that has a credential in it.

## Tools for `process`

`databook process` runs Jena and Saxon. Say where they are in either file of the second kind:

```toml
[processor."https://w3id.org/databook/plugins/core#jena-sparql"]
command = "/opt/jena/bin/sparql"

[processor."https://w3id.org/databook/plugins/core#saxon-xslt"]
jar = "/opt/saxon/saxon-he-12.jar"
```

[`js/processors.default.toml`](../js/processors.default.toml) lists all of them.

## Environment variables

| Variable | Purpose | CLI |
| --- | --- | --- |
| `DATABOOK_PROCESSORS` | The file with named servers | both |
| `DATABOOK_FUSEKI_AUTH` | Credential for a triplestore | both |
| `DATABOOK_BRIDGE_ENDPOINT`, `DATABOOK_BRIDGE_AUTH` | HolonBridge's address and your token | both |
| `DATABOOK_AUTH` | Credential for `fetch` | both |
| `DATABOOK_BLOCK_STYLE` | `inline` writes block ids inside the fence, for a CLI from before 19 May 2026 | both |
| `DATABOOK_DEBUG` | Any value: print full error traces | both |
| `JENA_HOME` | Where Jena is: the folder with `bin` and `bat` in it | both |
| `SAXON_JAR`, `JVM_ARGS` | Saxon, and options for Java | Node.js |
| `ANTHROPIC_API_KEY` | For `prompt` | Node.js |
