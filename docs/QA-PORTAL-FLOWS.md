## Local Portal QA Sweep

| Flow | Portal(s) | Primary validation steps | Notes |
| --- | --- | --- | --- |
| Secondary marketplace | `web/marketplace` / `web/arc-portal` marketplace route | Start portal, visit `/collection`, filter/trade, ensure listings load and price badge renders | Confirm nav entry works |
| Fractional ownership + governance | `web/arc-portal/fractional-ownership`, `/governance` | Ensure listings grid returns data, governance cards show real vote counts, DAO panels respond to filters | Watch for placeholders in metrics/proposal/voting components |
| Exhibition loans | `web/arc-portal/exhibition-loans` | Verify loan dashboard loads, applications/active loans sections show rows, voting panel lists actual incidents | Check active loan action buttons and toast feedback |
| CMS sessions | `web/arc-portal/cms/sessions` | Load session list, drill into detail page, verify JSON view + export spec form appear | Replicate with recently created session |
| Chain registry | `web/arc-portal/chain-registry` | Refresh table, edit an entry, disable/enable a row, confirm save/delete feedback | Validate lookup uses normalized API base |

### Execution notes
1. Bring the stack up via `npm run dev` (or `npm run dev:full` if API build is needed) before running `npm run smoke:portals`.  
2. Record findings per flow (pass/fail, URL, screenshots if needed) inside this doc or the relevant feature doc (`MARKETPLACE_COMPLETE.md`, `ADMIN_FEATURES_GUIDE.md`, etc.).  
3. If any governance panel remains static, note the missing data fields (participation_pct, voting_end, etc.) so we can prioritize connecting them to the same ops endpoints you already aligned for loans.  

### Next?
- Re-run `npm run smoke:portals` after QA to ensure still stable.  
- Log any regression for follow-up and freeze new feature work until the stabilization PR is merged.
