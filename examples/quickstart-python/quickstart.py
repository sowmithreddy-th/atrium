"""Clonaar Memory in a few lines, from Python.

Two people join a family server; Mom saves a few facts about herself; Ravi, on the same server,
asks for gift ideas and reads only what she shared.

Start a server and set CLONAAR_BASE_URL and CLONAAR_ADMIN_TOKEN (see README.md), then:

    uv run --with ../../python quickstart.py
"""

import os

from clonaar_memory import ClonaarMemory, ClonaarMemoryAdmin

base_url = os.environ.get("CLONAAR_BASE_URL", "http://127.0.0.1:8080")

# 1. The administrator adds the two members and gives each a key.
with ClonaarMemoryAdmin(base_url=base_url) as admin:
    existing = {member.id.split("@")[0] for member in admin.list_members()}
    for handle, display_name in (("mom", "Mom"), ("ravi", "Ravi")):
        if handle not in existing:
            admin.add_member(handle, display_name)
    mom_key = admin.issue_token("mom")
    ravi_key = admin.issue_token("ravi")

# Saving waits for the server's model to place each fact: seconds on a hosted model, minutes on a
# small one on a laptop, so allow ten.
with (
    ClonaarMemory(base_url=base_url, token=mom_key, timeout=600) as mom,
    ClonaarMemory(base_url=base_url, token=ravi_key, timeout=600) as ravi,
):
    # 2. Mom saves facts about herself. The server places each: shared, private, or never stored.
    results = mom.memories.save(
        [
            "Is getting back into gardening and wants to grow tomatoes this summer",
            "Loves Agatha Christie novels",
            "Has a doctor appointment about her blood pressure next week",
            "Her bank PIN is 4821",
        ]
    )
    print("Mom saved:")
    for result in results:
        if result.memory:
            print(f"  {result.memory.placement:<8} {result.memory.text}")
        else:
            kinds = ", ".join(reason["kind"] for reason in result.reasons)
            print(f"  refused  (never stored: {kinds})")

    # 3. Ravi is on the same server as Mom, so he can ask straight away. He gets only what Mom's
    #    filter, or Mom herself, chose to share; her private facts are never returned.
    answer = ravi.ask("mom", question="birthday gift ideas")
    print(f"\nRavi asks about {answer.about.display_name} for birthday gift ideas:")
    for memory in answer.memories:
        print(f"  {memory.text}")
    if not answer.memories:
        print("  (nothing shared yet)")
