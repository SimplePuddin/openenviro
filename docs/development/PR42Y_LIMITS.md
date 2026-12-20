# Compare one capacity limit

In the local Scientific Studio, follow [the report example](PR42X_ASSISTANT.md). Select a share and choose **Which capacity binds first?** The answer covers the whole study even if you are looking at a later year. It reports the first year with positive full use of an editable limit and the first year an operating constraint fails. Multiple constraints can fail together. The investment budget is assessed separately before operation.

## Reproduce the calculation

1. Select the teaching city's 25% share. Of 4,500 wet tonnes accepted annually, 1,125 are requested for digestion. The operating year has 300 days.
2. Open **Compare a new limit**, choose **Digester intake** and enter **3**. Review the new limit, eligibility of all shares, selected cost, lowest maximum extra cost and total digestion. The ceiling permits 900 t/year. The 225 t shortfall first occurs in 2031. The conditional ledger sends 3,600 t to composting and 900 t to digestion. The requested 25% plan is excluded and has no admissible cost. Only the 0% plan remains eligible.
3. Cancel, then compare **3.75** t/day. The selected plan exactly fills the available capacity. Equality is allowed. Higher shares can still be excluded and change the regret comparison.
4. Approve a single draft change. Try a price scenario too. Undo and redo in order. Each step recalculates all five plans. The approved city stays unchanged. Export the recalculated study through the [municipal report](PR42W_MUNICIPAL.md) if you want to retain its assumptions.

The editor accepts absolute limits for wet intake per operating day, working volume in m³, annual cake and liquid receivers, the annual NH₃ + H₂S outlet in tonnes and annual emitted CH₄ in Nm³. Use up to six decimal places with no grouping. The form inserts a question with an explicit unit. Examples include **Çürütücü girişi = 3 t/gün?**, **Digester intake = 3 t/day?** and **Gärzulauf = 3 t/Tag?**. Settings and years refer to one study. Questions stay on the local host.

The diagnostic uses the reported annual flows and solver flags. Intake is clipped before downstream balances. An unmet share is still excluded. A simultaneous bottleneck may persist after another limit changes. Full use is reported at the precision of the ledger, excluding zero throughput. A screening limit does not establish equipment availability, permitted emissions, treatment contracts or expansion cost. Keep measured evidence and any investment decision separate.
