# @atrium-ai/filter

Places each fact about a person as `shared`, `private` or `never_store`, so other people's AI assistants
are only told what is meant for them.

> Under development as part of [Atrium](../../README.md). The placement model is being implemented in
> milestone M1.

## Placements

| Placement     | Meaning                                       |
| ------------- | --------------------------------------------- |
| `shared`      | People the person has approved may be told it |
| `private`     | Only the person's own assistant may use it    |
| `never_store` | It must not be kept at all                    |

When two checks disagree, the more protective placement wins (`stricterPlacement`).

## License

[Apache License 2.0](LICENSE).
