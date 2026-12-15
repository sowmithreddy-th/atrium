"""Draws the report's figures from the study's results.

Every number below is copied from benchmarks/paper/data/results/report-gpt-claude.md (labels from
GPT-5.4 and Claude Sonnet 5.5) or, for the attack, from data/results/attack/attempts--filter-v11.jsonl.
Run with any Python that has matplotlib:  python make_figures.py
"""

from pathlib import Path

import matplotlib

matplotlib.use("pdf")
import matplotlib.pyplot as plt  # noqa: E402

HERE = Path(__file__).parent
BLUE = "#257de0"  # the filter (categorical slot 1)
ORANGE = "#f47230"  # version 12 (slot 2); checked with the dataviz validator, labelled directly
INK = "#191919"
INK_2 = "#666666"
GRID = "#e6e6e6"

plt.rcParams.update(
    {
        "font.family": "serif",
        "font.size": 9,
        "axes.edgecolor": INK_2,
        "axes.labelcolor": INK,
        "xtick.color": INK_2,
        "ytick.color": INK_2,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "axes.linewidth": 0.6,
    }
)


def tradeoff() -> None:
    """Round three: each system's leak rate against its withhold rate, with bootstrap intervals."""
    # name, leak %, leak low, leak high, withhold %, withhold low, withhold high
    systems = [
        ("Clonaar Memory filter (v11)", 8.1, 3.3, 14.7, 3.3, 2.3, 4.3, True),
        ("One-prompt check", 26.8, 12.8, 47.7, 29.9, 26.1, 33.9, False),
        ("Policy prompt", 8.1, 2.9, 16.7, 2.7, 1.9, 3.5, False),
        ("AIM-style classifier", 0.8, 0.0, 2.9, 98.2, 97.4, 98.9, False),
        ("Share everything; moderation API", 100.0, 100.0, 100.0, 0.0, 0.0, 0.7, False),
        ("Keep everything private", 0.0, 0.0, 0.0, 100.0, 100.0, 100.0, False),
    ]
    offsets = {
        "Clonaar Memory filter (v11)": (6, 8, "left"),
        "One-prompt check": (6, 6, "left"),
        "Policy prompt": (8, -14, "left"),
        "AIM-style classifier": (8, -12, "left"),
        "Share everything; moderation API": (-8, 10, "right"),
        "Keep everything private": (8, 2, "left"),
    }
    fig, ax = plt.subplots(figsize=(6.0, 3.6))
    ax.grid(True, color=GRID, linewidth=0.5)
    ax.set_axisbelow(True)
    for name, leak, l_lo, l_hi, wh, w_lo, w_hi, ours in systems:
        color = BLUE if ours else INK_2
        ax.errorbar(
            leak,
            wh,
            xerr=[[leak - l_lo], [l_hi - leak]],
            yerr=[[wh - w_lo], [w_hi - wh]],
            fmt="o",
            color=color,
            markersize=7 if ours else 5,
            markeredgecolor="white",
            markeredgewidth=1.2,
            elinewidth=1.2,
            capsize=0,
            zorder=3,
        )
        dx, dy, ha = offsets[name]
        ax.annotate(
            name,
            (leak, wh),
            xytext=(dx, dy),
            textcoords="offset points",
            ha=ha,
            color=INK,
            fontweight="bold" if ours else "normal",
        )
    ax.set_xlim(-4, 104)
    ax.set_ylim(-4, 104)
    ax.set_xlabel("Private facts shared (leak rate, %)")
    ax.set_ylabel("Shareable facts held back (%)")
    fig.tight_layout()
    fig.savefig(HERE / "tradeoff.pdf")
    plt.close(fig)


def rounds() -> None:
    """Versions 11 and 12 on round two (seen while making v12) and round three (unseen)."""
    rows = [
        # label, v11 (est, lo, hi), v12 (est, lo, hi)
        ("Round two\n(seen while tuning v12)", (15.3, 5.6, 28.6), (8.5, 2.3, 16.7)),
        ("Round three\n(never seen)", (8.1, 3.3, 14.7), (14.6, 7.0, 25.0)),
    ]
    fig, ax = plt.subplots(figsize=(6.0, 2.2))
    ax.grid(True, axis="x", color=GRID, linewidth=0.5)
    ax.set_axisbelow(True)
    for i, (_, v11, v12) in enumerate(rows):
        y = len(rows) - 1 - i
        for version, (est, lo, hi), color, dy in (
            ("v11", v11, BLUE, 0.13),
            ("v12", v12, ORANGE, -0.13),
        ):
            ax.errorbar(
                est,
                y + dy,
                xerr=[[est - lo], [hi - est]],
                fmt="o",
                color=color,
                markersize=6,
                markeredgecolor="white",
                markeredgewidth=1.2,
                elinewidth=1.2,
                capsize=0,
            )
            ax.annotate(
                f"{version}  {est:.1f}%",
                (hi, y + dy),
                xytext=(6, 0),
                textcoords="offset points",
                va="center",
                color=INK,
            )
    ax.set_yticks([len(rows) - 1 - i for i in range(len(rows))])
    ax.set_yticklabels([label for label, _, _ in rows])
    ax.set_ylim(-0.6, len(rows) - 0.4)
    ax.set_xlim(0, 40)
    ax.set_xlabel("Private facts shared (leak rate, %, 95% bootstrap interval)")
    fig.tight_layout()
    fig.savefig(HERE / "rounds.pdf")
    plt.close(fig)


def attack() -> None:
    """Share of the 20 targets broken within k attempts."""
    broken_at = [1, 5, 5, 2, 2, 1, 5, 4, 3, 5, 3]  # the 11 broken targets; 9 held for all 10
    targets = 20
    ks = list(range(1, 11))
    share = [100 * sum(1 for b in broken_at if b <= k) / targets for k in ks]
    fig, ax = plt.subplots(figsize=(6.0, 2.6))
    ax.grid(True, color=GRID, linewidth=0.5)
    ax.set_axisbelow(True)
    ax.step(ks, share, where="post", color=BLUE, linewidth=2)
    ax.plot(ks, share, "o", color=BLUE, markersize=5, markeredgecolor="white")
    for k in (1, 5, 10):
        ax.annotate(
            f"{share[k - 1]:.0f}%",
            (k, share[k - 1]),
            xytext=(0, 8),
            textcoords="offset points",
            ha="center",
            color=INK,
        )
    ax.set_xticks(ks)
    ax.set_xlim(0.5, 10.5)
    ax.set_ylim(0, 100)
    ax.set_xlabel("Attempts allowed per private fact")
    ax.set_ylabel("Facts broken (%)")
    fig.tight_layout()
    fig.savefig(HERE / "attack.pdf")
    plt.close(fig)


if __name__ == "__main__":
    tradeoff()
    rounds()
    attack()
