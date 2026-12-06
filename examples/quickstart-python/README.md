# Quick start in Python

[`quickstart.py`](quickstart.py) is the [TypeScript quick start](../quickstart) in Python: two
invented people, Mom and Ravi; Mom saves facts, approves Ravi, and Ravi asks for gift ideas.

```sh
# With a server running (see ../README.md):
export ATRIUM_BASE_URL=http://127.0.0.1:8080 ATRIUM_ADMIN_TOKEN=...
uv run --with ../../python quickstart.py
```

`--with ../../python` installs the client from this repository. Once `atrium-ai` is released,
`pip install atrium-ai` works too.
