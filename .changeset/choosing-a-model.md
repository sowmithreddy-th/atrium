---
"@clonaar/server": patch
---

Choosing the model that sorts facts is clearer, on the setup page and under **Change the model** on
the administration page. The three choices are cards that say where facts go and what they cost:
OpenAI (recommended, with the tested model), Anthropic, or your own computer, where nothing leaves
the server. Each choice shows only its own fields and where to get its key. For a model on your own
computer the name can be left empty: Clonaar Memory asks the model server which models it has, uses the only
one, or offers them as a list with the tested one picked. A name the server does not have brings up
the same list. When a model's check fails, the reason appears beside the model fields, with what was
typed kept; a model server on `localhost` that cannot be reached also gets the Docker address to use.
A model that answers its check slowly is saved with a note on how to give it longer. The
administration page says where facts go for the model in use.
