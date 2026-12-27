# Turn Swap

Members of a savings circle (ajo, esusu, adashe) can swap payout months without saying why they need the money.

Each member ranks the months in private. Ordinary code then finds swaps that leave nobody worse off than the draw. An assistant on the page can turn "my rent is due in May" into a ranking, find the swaps, and lock the new order after you confirm.

This is a first version. It holds one sample circle in the visitor's browser, so members can't use it from their own phones yet.

## Check it

From a copy of https://github.com/cognizant-ai-labs/agentic-web, with Node.js 22 or newer and Chrome:

    node conformance/check_site.mjs https://YOUR-NAME.github.io/turn-swap/

To test the swap code, run this in this folder:

    node --test "tests/*.test.mjs"

## Change it

| File | What it holds |
| --- | --- |
| `js/circle-data.js` | The sample members, months, amounts and rankings |
| `js/swap-rings.js` | The swap method ("top trading cycles", Shapley and Scarf, 1974) |
| `js/rank-by-need.js` | How "I need it by May" becomes a ranking |
| `js/app.js` | The page, and the rules both the buttons and the assistant follow |
| `js/free-models.js` | What the chat does when a free AI model is full |
| `site-actions.js` | What the assistant is allowed to do on the page |
| `turn_swap.hocon` | The two agents and their instructions |
| `agent-manifest.json` | The public description other sites and the judges' check read |

After you change `turn_swap.hocon` or `agent-manifest.json`, build again from the agentic-web copy:

    node skills/agentify-website/scripts/build_network.mjs PATH/TO/turn-swap/turn_swap.hocon --manifest PATH/TO/turn-swap/agent-manifest.json

Don't edit `turn_swap.network.json`, `agent-mcp.json`, `.well-known/`, `bridge/` or `runtime/` by hand.

## Credits

`runtime/`, `bridge/` and parts of `site.js` and `styles.css` come from [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web), under the Apache License 2.0 (`LICENSE`). The Bitter typeface is under the SIL Open Font License (`fonts/Bitter-OFL.txt`).
