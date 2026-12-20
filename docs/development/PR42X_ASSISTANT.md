# Ask about a municipal investment decision

Open the **local Scientific Studio**. Choose **Follow compost to a buyer** and approve the teaching city, or review a compatible city with a compost receiver. In **Compare investments**, enter assumptions or explicitly load the synthetic settings. Calculate the five plans. **Explain the decision** appears just above **Municipal report**. Before calculation the same control goes to the first missing input or to the calculation button. The public Pages site alone cannot run this local study.

## Try the teaching case

1. Ask **Which plan wins?** The cheapest shares in the two markets are 75% and 0%. Under an 80% cut to the export price, the 25% share has the smallest maximum extra cost. Its lead over 0% is only EUR 155.06 over 2031–2040. No market probabilities enter the calculation. The row selected for inspection can differ from the winning share.
2. Open the evidence. Trace a share to its comparison row or the selected year to its physical ledger. At 25% in 2031, 1,125 of 4,500 wet tonnes go to digestion and 3,375 to composting. Select 100% and check the EUR 50,000 capital shortfall. It occurs before operation. No cost or rank is assigned to excluded plans. A 20-year study has no feasible choice in this example.
3. Ask **What if the export price drops by 80.1%?** or **Elektrik satış fiyatı %80,1 düşerse?**. The additional 0.1 percentage point reduces net sales revenue. Sales use EUR 0.04378/kWh and purchases retain EUR 0.22/kWh. The 0% plan now leads 25% by EUR 70.68. A drop *to* a price level needs clarification. The assistant accepts explicit reductions of 0–100% with up to six decimal places.
4. Cancel to keep the present study. Alternatively apply to the draft, undo and redo. Each operation recomputes the study. Only the price cut changes. The editor retains up to 20 recent changes within the active calculation. Manual editing, loading settings, a new calculation or leaving the study clears this history. Use the [existing report and replay procedure](PR42W_MUNICIPAL.md) to keep the chosen inputs.
5. Inspect sources and limitations. A single feasible plan has no runner-up margin. An exact tie goes to the smaller share. The comparison is a screening of five shares with assumed prices. Verify measurements, capacity, treatment outlets and contracts separately. Joint thermal allocation, full life cycle impacts and the [LandGEM reference discrepancy](../models/landgem-reference.md) remain open.

## Calculation and privacy boundary

The [parser](../../tools/science/studio/report_intent.py) recognizes a limited set of local questions in English, Turkish and German. Questions are processed by the loopback Studio in the current session. No external model, provider key, saved conversation or new archive format is involved. Unknown targets, ambiguous units, requests to transmit and out-of-range values produce no proposal.

The host rebuilds the [municipal study](../../tools/science/studio/municipal_service.py) from the current CityDesk revision using the existing investment engine. Explanations preserve numeric paths by share and year. Repricing uses the original cash calculation and ranking precision. The display rounds only for reading. A report signature identifies numerical inputs and results across languages. Approval separately binds the city ID, revision, input basis, exact recovery bytes, settings including period, selected share, year, language, question and both report signatures to this host session. On approval the host parses the question again and rebuilds both reports. It returns a study without writing a city revision. Only the active editor can replace its draft. Changing a question or selection dismisses its proposal. Switching language regenerates the answer. Late replies are discarded.

## Verification and remaining evidence

Use a clean checkout with the paired production build and installed local module as in [the municipal checks](PR42W_MUNICIPAL.md). Run from the repository root with a new evidence directory outside the checkout.

```sh
python -B tools/science/studio/report_intent_checks.py -v
python -B tools/science/studio/assistant_audit.py --out ../checks/assistant-audit.json
python -B -m unittest discover -s tools/sdk -p test_report_assistant.py
node tools/science/studio/verify_assistant.mjs "$(command -v python)" ../checks/assistant-browser "$PWD/../checks/modules"
```

The independent audit discounts annual quantities using rational arithmetic. The teaching case switches from 25% at a cut of 80.0686% to 0% at 80.0687%. This checks repricing conditional on the model's physical outputs. The browser covers three widths in each language, keyboard tasks, delayed results, draft history, local downloads and absence of outgoing requests. Retain the prior report, offline, archive, capacity, SDK and release checks. For a consented usability pilot, ask students and practicing engineers to find the supporting annual row, explain a reversal and undo it. Record first-attempt completion, repeated entries, mistakes, assistance and time separately. Scripted runs supply no human or field evidence.
