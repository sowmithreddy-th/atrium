# Quick start in Python

[`quickstart.py`](quickstart.py) is the [TypeScript quick start](../quickstart) in Python: two
invented people, Mom and Ravi; Mom saves facts, and Ravi asks for gift ideas.

```sh
# With a server running (see ../README.md):
export CLONAAR_BASE_URL=http://127.0.0.1:8080 CLONAAR_ADMIN_TOKEN=...
uv run --with ../../python quickstart.py
```

`--with ../../python` installs the client from this repository. Once `clonaar-memory` is released,
`pip install clonaar-memory` works too.
