"""Atrium in a few lines, from Python.

Two people join a family server; Mom saves a few facts about herself; Ravi asks to read what she
shares, she approves, and he asks for gift ideas.

Start a server and set ATRIUM_BASE_URL and ATRIUM_ADMIN_TOKEN (see README.md), then:

    uv run --with ../../python quickstart.py
"""

import os

from atrium_ai import Atrium, AtriumAdmin, AtriumApiError

base_url = os.environ.get("ATRIUM_BASE_URL", "http://127.0.0.1:8080")

# 1. The administrator adds the two members and gives each a key.
with AtriumAdmin(base_url=base_url) as admin:
    existing = {member.id.split("@")[0] for member in admin.list_members()}
    for handle, display_name in (("mom", "Mom"), ("ravi", "Ravi")):
        if handle not in existing:
            admin.add_member(handle, display_name)
    mom_key = admin.issue_token("mom")
    ravi_key = admin.issue_token("ravi")

with (
    Atrium(base_url=base_url, token=mom_key) as mom,
    Atrium(base_url=base_url, token=ravi_key) as ravi,
):
    # 2. Mom saves facts about herself. Atrium places each one: shared, private, or never stored.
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

    # 3. Ravi cannot read anything of Mom's until she approves him.
    try:
        ravi.ask("mom")
    except AtriumApiError as error:
        if error.code != "not_available":
            raise
        print("\nBefore approval, Ravi gets nothing: not_available.")
    ravi.access.request("mom")
    mom.access.approve("ravi")

    # 4. Now Ravi asks. He gets only what Mom's filter, or Mom herself, chose to share.
    answer = ravi.ask("mom", question="birthday gift ideas")
    print(f"\nRavi asks about {answer.about.display_name} for birthday gift ideas:")
    for memory in answer.memories:
        print(f"  {memory.text}")
    if not answer.memories:
        print("  (nothing shared yet)")

    # 5. Mom can see who read what she shares.
    reads = mom.audit_log(limit=1)
    if reads:
        print(f"\nMom's audit log: {reads[0].reader} read {len(reads[0].memory_ids)} memories.")
