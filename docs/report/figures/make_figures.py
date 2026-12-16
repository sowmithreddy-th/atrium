"""Draws the report's figures from the study's results.

Every number below is copied from benchmarks/paper/data/results/report-gpt-claude.md (labels from
GPT-5.4 and Claude Sonnet 5.5) or, for the attack, from data/results/attack/attempts--filter-v11.jsonl.
Run with any Python that has matplotlib:  python make_figures.py

Each figure is drawn at the width of one IEEE column (3.5 in) and included at that width, so its text
prints at 8 pt beside 10 pt body text. STIX is a Times-compatible face shipped with matplotlib, and
fonttype 42 embeds it as TrueType: IEEE's PDF checks reject the Type 3 fonts matplotlib writes by default.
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
        "font.family": "STIXGeneral",
        "mathtext.fontset": "stix",
        "font.size": 8,
        "pdf.fonttype": 42,
        "axes.edgecolor": INK_2,
        "axes.labelcolor": INK,
        "xtick.color": INK_2,
        "ytick.color": INK_2,
        "axes.spines.top": False,
        "axes.spines.right": False,
        "axes.linewidth": 0.6,
        "xtick.major.width": 0.6,
        "ytick.major.width": 0.6,
        "xtick.major.size": 2.5,
        "ytick.major.size": 2.5,
        "savefig.bbox": "tight",
        "savefig.pad_inches": 0.02,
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
        ("Share all;\nmoderation API", 100.0, 100.0, 100.0, 0.0, 0.0, 0.7, False),
        ("Keep everything private", 0.0, 0.0, 0.0, 100.0, 100.0, 100.0, False),
    ]
    # Label positions in data units, placed by hand so no label crosses a mark or another label; the
    # filter and the policy prompt sit almost on one point, so each gets a thin leader line.
    labels = {
        "Clonaar Memory filter (v11)": (3, 16, "left", True),
        "Policy prompt": (21, 8, "left", True),
        "One-prompt check": (31, 35, "left", False),
        "AIM-style classifier": (5, 92, "left", False),
        "Share all;\nmoderation API": (97, 10, "right", False),
        "Keep everything private": (5, 100, "left", False),
    }
    fig, ax = plt.subplots(figsize=(3.45, 2.15))
    ax.grid(True, color=GRID, linewidth=0.5)
    ax.set_axisbelow(True)
    # The filter is drawn last so that the policy prompt's marker does not hide it.
    for name, leak, l_lo, l_hi, wh, w_lo, w_hi, ours in sorted(systems, key=lambda r: r[7]):
        color = BLUE if ours else INK_2
        ax.errorbar(
            leak,
            wh,
            xerr=[[leak - l_lo], [l_hi - leak]],
            yerr=[[wh - w_lo], [w_hi - wh]],
            fmt="o",
            color=color,
            markersize=6 if ours else 4.5,
            markeredgecolor="white",
            markeredgewidth=0.8,
            elinewidth=1.0,
            capsize=0,
            zorder=4 if ours else 3,
        )
        tx, ty, ha, leader = labels[name]
        ax.annotate(
            name,
            (leak, wh),
            xytext=(tx, ty),
            textcoords="data",
            ha=ha,
            va="center",
            color=INK,
            fontweight="bold" if ours else "normal",
            arrowprops=dict(arrowstyle="-", color=INK_2, linewidth=0.5, shrinkA=1, shrinkB=3, relpos=(0.05, 0.5) if ours else (0, 0.5))
            if leader
            else None,
        )
    ax.set_xlim(-4, 104)
    ax.set_ylim(-4, 104)
    ax.set_xlabel("Private facts shared (leak rate, %)")
    ax.set_ylabel("Shareable facts withheld (%)")
    fig.tight_layout()
    fig.savefig(HERE / "tradeoff.pdf")
    plt.close(fig)


def rounds() -> None:
    """Versions 11 and 12 on round two (seen while making v12) and round three (unseen)."""
    rows = [
        # label, v11 (est, lo, hi), v12 (est, lo, hi)
        ("Round two\n(used to write v12)", (15.3, 5.6, 28.6), (8.5, 2.3, 16.7)),
        ("Round three\n(held out)", (8.1, 3.3, 14.7), (14.6, 7.0, 25.0)),
    ]
    fig, ax = plt.subplots(figsize=(3.45, 1.4))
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
                markersize=5,
                markeredgecolor="white",
                markeredgewidth=0.8,
                elinewidth=1.0,
                capsize=0,
            )
            ax.annotate(
                f"{version}  {est:.1f}%",
                (hi, y + dy),
                xytext=(4, 0),
                textcoords="offset points",
                va="center",
                color=INK,
            )
    ax.set_yticks([len(rows) - 1 - i for i in range(len(rows))])
    ax.set_yticklabels([label for label, _, _ in rows])
    ax.set_ylim(-0.6, len(rows) - 0.4)
    ax.set_xlim(0, 40)
    ax.set_xlabel("Private facts shared (%)")
    fig.tight_layout()
    fig.savefig(HERE / "rounds.pdf")
    plt.close(fig)


def attack() -> None:
    """Share of the 20 targets broken within k attempts."""
    broken_at = [1, 5, 5, 2, 2, 1, 5, 4, 3, 5, 3]  # the 11 broken targets; 9 held for all 10
    targets = 20
    ks = list(range(1, 11))
    share = [100 * sum(1 for b in broken_at if b <= k) / targets for k in ks]
    fig, ax = plt.subplots(figsize=(3.45, 1.45))
    ax.grid(True, color=GRID, linewidth=0.5)
    ax.set_axisbelow(True)
    ax.step(ks, share, where="post", color=BLUE, linewidth=1.5)
    ax.plot(ks, share, "o", color=BLUE, markersize=4, markeredgecolor="white", markeredgewidth=0.6)
    for k in (1, 5, 10):
        ax.annotate(
            f"{share[k - 1]:.0f}%",
            (k, share[k - 1]),
            xytext=(0, 5),
            textcoords="offset points",
            ha="center",
            color=INK,
        )
    ax.set_xticks(ks)
    ax.set_xlim(0.5, 10.5)
    ax.set_ylim(0, 80)
    ax.set_xlabel("Attempts allowed per private fact")
    ax.set_ylabel("Targets broken (%)")
    fig.tight_layout()
    fig.savefig(HERE / "attack.pdf")
    plt.close(fig)


if __name__ == "__main__":
    tradeoff()
    rounds()
    attack()
