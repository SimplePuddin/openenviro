"""Read-only exact evidence inspector. No rerun, no inferred browser pass."""
import json
from pathlib import Path
import sys
from hashlib import sha256
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[2]
sys.path[:0]=[str(ROOT/'tools/unified'),str(HERE.parent/'profile'),str(HERE.parent/'study')]
from gate import optimizer_identities
from profile_evidence import verify_bundle
from decision_evidence import verify_decisions
from process_evidence import verify_processes
from thermal_evidence import verify_thermal
from portfolio_evidence import verify_conversions, verify_joint
from accounting_evidence import verify_accounting
from planner_evidence import verify_planner
from size_evidence import verify_sizes
from finance_evidence import verify_finance
from routing_evidence import verify_routing
from flow_evidence import verify_flow
from city_evidence import verify_city, verify_capacity
from bounds import parse

TESTS=['test_workspace.StudioTests.'+n for n in ['test_alternative_cost_uses_existing_engine','test_corrupt_duplicate_or_traversal_zip_is_rejected','test_denied_post_framing_and_deadline','test_denied_post_loopback_and_recovery','test_http_host_origin_token_and_static_allowlist','test_infeasible_volume_has_no_plan_and_explains_bound','test_open_is_read_only_and_requires_acknowledgement','test_real_profile_open_has_blank_required_review','test_reference_npc_and_annual_mass','test_reopen_preserves_exact_inputs_and_requires_fresh_run','test_transport_limits_and_duplicate_keys','test_wrong_review_and_session_refused_without_changes']]
TESTS += ['test_decision.DecisionTests.'+n for n in ['test_actual_http_decision_roundtrip_and_independent_export','test_corrupt_record_and_wrong_source_refused','test_import_never_returns_claimed_result','test_impossible_cost_ceiling_no_plan','test_impossible_recovery_no_plan','test_independent_constrained_water_and_material_oracle','test_source_bound_download_and_restore_requires_new_consent','test_stale_session_foreign_run_and_resource_limit','test_strict_numeric_and_acknowledgement','test_tampered_parent_is_refused']]
TESTS += ['test_process.ProcessTests.'+n for n in ['test_corrupt_wrong_source_and_untrusted_result_replay','test_explicit_assumptions_and_strict_numeric','test_http_actual_process_download_restore_and_origin','test_independent_compost_and_ad_mass_energy_oracle','test_inert_or_overdrawn_biodegradable_inventory_refused','test_material_selection_and_capacity_bypass','test_no_double_count_or_baseline_mutation','test_wrong_or_tampered_parent_and_resource_limit']]
TESTS += ['test_thermal.ThermalTests.'+n for n in ['test_capacity_fossil_split_and_no_baseline_mutation','test_checksum_foreign_binding_and_replayed_claims','test_explicit_ash_and_lhv_refusal','test_fate_allocations_exclusive_and_unresolved','test_http_download_restore_and_fresh_consent','test_independent_mass_energy_and_fate_oracle','test_stale_run_resource_limit_and_tamper','test_strict_settings_consent_and_provenance']]
TESTS += ['test_portfolio.PortfolioTests.'+n for n in ['test_capacity_bypass_and_annual_source_balance', 'test_conversion_rejects_missing_nonfinite_and_excess_yields', 'test_conversion_restore_is_query_only_and_source_bound', 'test_five_routes_exclusive_common_feed_and_closure', 'test_gasification_independent_agent_species_mass_oracle', 'test_portfolio_actual_http_download_restore_and_replay', 'test_portfolio_explicit_fates_and_zero_capacity_unresolved', 'test_portfolio_missing_fields_consent_and_stale_parent', 'test_portfolio_record_tamper_and_result_not_trusted', 'test_portfolio_rejects_overlapping_request_and_duplicate_facilities', 'test_portfolio_shared_capacity_refuses_joint_overrun', 'test_pyrolysis_independent_element_and_energy_oracle']]
TESTS += ['test_portfolio.PortfolioTests.test_changed_study_http_rejects_portfolio_and_both_conversions_before_plan_lookup','test_portfolio.PortfolioTests.test_same_study_missing_plan_and_material_refused_before_source_lookup']
TESTS += ['test_accounting.AccountingTests.'+n for n in ['test_accounting_limits_do_not_consume_or_weaken_process_limits', 'test_finite_ranking_and_pareto_tradeoff', 'test_incomparable_design_capacity_and_duplicate_refused', 'test_independent_annual_discount_cost_climate_and_transport', 'test_missing_numeric_price_source_and_consent_refused', 'test_real_http_download_restore_recalculate_and_changed_study', 'test_restore_never_trusts_claimed_result_and_wrong_price_or_study', 'test_unresolved_is_not_ranked_or_zero_cost', 'test_wte_fossil_separate_from_declared_other_emissions']]
TESTS += ['test_planner.PlannerTests.'+n for n in ['test_actual_http_download_reopen_changed_study_and_limits', 'test_capacity_and_budget_infeasible_never_issue_plan', 'test_climate_objective_and_no_build', 'test_five_technologies_common_feed_and_actual_replay', 'test_joint_material_and_receiving_constraints', 'test_evidence_verification_imports_without_solver_site_packages', 'test_missing_fates_factor_or_window_refused', 'test_nonoptimal_status_never_issues_incumbent', 'test_optimal_late_commission_independent_discount_oracle', 'test_replacements_start_year_and_full_capacity', 'test_restore_only_inputs_stale_before_lookup_and_tamper']]
TESTS += ['test_sizes.SizeTests.'+name for name in (
    'test_independent_sizing_and_discount_delta', 'test_objective_switch_and_hard_ceiling',
    'test_cross_product_requires_both_larger_sizes', 'test_never_stacks_capacities_or_skips_shared_receivers',
    'test_lifetime_replacement_is_substituted_once', 'test_no_build_tie_prefers_base',
    'test_one_nonoptimal_case_withholds_selection', 'test_validate_every_option_before_solving',
    'test_option_scope_and_fresh_consent', 'test_tamper_and_stale_references_before_lookup',
    'test_independent_record_quotas', 'test_http_download_settings_replay_and_changed_study')]
CHECKS=['Blank local workspace; no implicit example or result','Explicit review consent required','Blank numeric refused; decimal comma restores real 25-year reference NPC','Actual browser study ZIP download','Edited scenario marks previous output historical; independent discounted-cost delta','Infeasible volume displays necessary bound, certificates and no feasible report','Downloaded ZIP reopens exact inputs, clears old runs and recalculates','Actual profile and matching archive import requires missing reviewed cost fields','Three locales and nine responsive layouts; blank input survives locale changes','No external requests or runtime exceptions']
CHECKS[4:4]=['Decision requires explicit thresholds and separate consent','Actual constrained solve matches water and recovery oracle; material ledger visible','Decision controls preserve raw limits in all three languages and nine layouts','Actual downloaded decision record matches selected issued study','Impossible recovery threshold issues an infeasibility certificate and no plan','Decision import restores only settings; fresh acknowledgement and solve reproduce the result']
CHECKS.insert(CHECKS.index('Edited scenario marks previous output historical; independent discounted-cost delta')+1,'Changed assumptions refuse the old decision record')
CHECKS[CHECKS.index('Edited scenario marks previous output historical; independent discounted-cost delta'):CHECKS.index('Edited scenario marks previous output historical; independent discounted-cost delta')]=['Process review requires explicit material, assumptions and separate consent','Compost uses issued residual inventory, capacity and independent yield/area oracle','Process review preserves inputs across three locales and nine layouts','AD uses explicit CHONS and capacity, shows methane, liquid digestate and reactor sizing','Inert residual cannot be credited as degradable AD feed','Process download restores only settings and requires fresh consent and calculation']
CHECKS.insert(CHECKS.index('Changed assumptions refuse the old decision record')+1,'Changed assumptions refuse the old process record')
CHECKS[CHECKS.index('Edited scenario marks previous output historical; independent discounted-cost delta'):CHECKS.index('Edited scenario marks previous output historical; independent discounted-cost delta')]=['WtE requires consent, closes mass and energy and issues explicit unresolved solid fates','Thermal assumptions persist across three locales and nine layouts','Low wet LHV and overallocated residue fates refuse a thermal plan','Thermal download restores only settings and requires a fresh calculation']
CHECKS.insert(CHECKS.index('Changed assumptions refuse the old process record')+1,'Changed assumptions refuse the old thermal record')
CHECKS[CHECKS.index('Edited scenario marks previous output historical; independent discounted-cost delta'):CHECKS.index('Edited scenario marks previous output historical; independent discounted-cost delta')]=['Pyrolysis rejects unbalanced declared elements and exports independently checked product and chemical-energy ledgers', 'Gasification uses explicit agent and species yields; chemical energy is not recovered power', 'Declared conversion inputs persist across three locales and nine responsive layouts', 'Five staged routes cannot overallocate one issued residual component', 'Shared receiving capacity overrun refuses a joint result rather than silently clipping routes', 'Five simultaneous routes close common mass and declared outlet ledgers; actual portfolio download', 'Portfolio route and fate declarations survive three languages and nine responsive layouts', 'Portfolio import restores only route and fate settings; fresh consent and calculation reproduce the result']
CHECKS.insert(CHECKS.index('Changed assumptions refuse the old thermal record')+1,'Changed assumptions refuse an old joint portfolio')
CHECKS[CHECKS.index('Edited scenario marks previous output historical; independent discounted-cost delta'):CHECKS.index('Edited scenario marks previous output historical; independent discounted-cost delta')]=['Accounting stages three issued portfolios and refuses missing factors and consent', 'Known gross cost selection excludes unresolved mass and ranks the cheaper complete alternative', 'Accounting preserves raw common factors across three locales and nine layouts', 'Impossible gross cost ceiling selects no submitted alternative', 'Climate objective changes finite selection and actual downloaded accounting record', 'Accounting import restores only settings and requires fresh consent and solve']
CHECKS.insert(CHECKS.index('Changed assumptions refuse an old joint portfolio')+1,'Changed assumptions refuse an old accounting record')
CHECKS[CHECKS.index('Edited scenario marks previous output historical; independent discounted-cost delta'):CHECKS.index('Edited scenario marks previous output historical; independent discounted-cost delta')]=['Planner stages only a complete design and requires explicit investment inputs and consent', 'Actual MILP commissions five fixed facilities in the only allowed year and downloads the verified plan', 'Planner investment inputs survive three locales and nine layouts', 'Impossible annual capacity threshold issues no feasible plan', 'Planner import restores inputs only and requires fresh acknowledgement and solve']
CHECKS.insert(CHECKS.index('Changed assumptions refuse an old accounting record')+1,'Changed assumptions refuse an old planner record')
i = CHECKS.index('Edited scenario marks previous output historical; independent discounted-cost delta')
CHECKS[i:i] = [
    'Size comparison requires distinct options, explicit inputs and separate consent',
    'Size assumptions and decimal editing persist across three languages and nine layouts',
    'Four size combinations yield three feasible cases and the verified joint size download',
    'Changing a size invalidates only the comparison and equal capacities are refused',
    'Size record reopens settings only and fresh consent reproduces cost']
CHECKS.insert(CHECKS.index('Changed assumptions refuse an old planner record')+1,
              'Changed assumptions refuse an old size comparison')
TESTS += ['test_finance.FinanceTests.'+name for name in (
    'test_capped_100_t_product_and_40_t_management','test_internal_quality_buffer_freight_and_fx',
    'test_irr_normal_negative_zero_and_ambiguous','test_payback_requires_sustained_recovery',
    'test_discount_zero_and_gate_break_even','test_closed_market_exact_gross_bridge_and_no_mutation',
    'test_cash_schedule_nominal_pv_and_disposal_offset','test_replacement_and_early_retirement',
    'test_unused_facility_has_no_terminal_value','test_energy_combines_net_ad_and_wte_with_one_offtake',
    'test_no_chemical_power_or_unclaimed_upstream_sale','test_invalid_market_and_life_refused_before_solver',
    'test_incomplete_or_infeasible_is_not_ranked','test_source_checksum_stale_and_exported_totals_untrusted',
    'test_phased_upgrade_replaces_capital_and_restarts_renewals',
    'test_late_expansion_never_licenses_early_throughput',
    'test_separate_finance_quotas','test_local_http_download_and_fresh_consent')]
i = CHECKS.index('Edited scenario marks previous output historical; independent discounted-cost delta')
CHECKS[i:i] = [
    'Finance requires separate review and never infers missing costs',
    'Finance inputs and labels survive three languages and nine layouts',
    'Capped sales reverse the investment ranking and export 225 annual cash flows',
    'Negative offtake is refused and edits invalidate only finance',
    'Finance import restores assumptions only and reproduces the net ranking after consent']
CHECKS.insert(CHECKS.index('Changed assumptions refuse an old size comparison')+1,
              'Changed assumptions refuse an old finance record')
ASSETS=['workspace.py','index.html','studio.css','studio.js','decision.py','process_review.py','thermal_review.py','conversion_review.py','portfolio_review.py','portfolio_accounting.py','portfolio_planner.py','portfolio_sizes.py','portfolio_finance.py','finance.js']
SHOTS=['empty-desktop.png','assumptions-desktop.png','results-desktop.png','blocked-desktop.png','assumptions-mobile-tr.png','decision-optimal-desktop.png','decision-mobile-tr.png','process-compost-desktop.png','process-mobile-tr.png','process-wte-desktop.png','conversion-pyrolysis-desktop.png','portfolio-desktop.png','portfolio-mobile-tr.png','accounting-mobile-tr.png','accounting-desktop.png','planner-desktop.png','planner-mobile-tr.png','sizes-desktop.png','sizes-mobile-tr.png','finance-desktop.png','finance-mobile-tr.png']


TESTS += ['test_city.CityTests.'+name for name in (
    'test_blank_zero_and_incomplete',
    'test_seed_recovery_and_cancel',
    'test_atomic_mass_and_provenance',
    'test_decimal_ambiguity_exponents_fraction_and_order',
    'test_dependency_reuse',
    'test_conflicting_preview_and_fork_recovery',
    'test_undo_redo_monotone_and_new_branch',
    'test_corrupt_oversize_profile_and_archive',
    'test_restart_and_both_stacks',
    'test_restore_collision_isolated_and_cancelable',
    'test_copy_bytes_and_version',
    'test_rehashed_history_rejected',
    'test_backup_revision_guard',
    'test_v1_through_v9_strict_read_city_only',
    'test_real_facility_refresh_and_explicit_teaching',
    'test_bound_study_variant_requires_fresh_approval',
    'test_changed_revision_refuses_old_handoff',
    'test_declared_facilities_never_become_teaching_inputs',
    'test_reject_injected_results_unconfirmed_or_wrong_revision')]
CHECKS[-1:-1] = [
    'City starts empty and missing fields cannot create a project',
    'City search and tab recovery preserve a decimal draft after invalid input',
    'City inputs retain labels and raw values in three languages and nine layouts',
    'City preview cancel undo and redo preserve the approved city mass',
    'Downloaded city and facility files replay the same revision in the core',
    'Handoff requires consent and archive restore opens a separate city after invalid file refusal']
CHECKS.insert(-1,'Recovery file restores approved inputs and undo history under a separate project identity')
ASSETS += ['p4_data.py','p4_transport.py','p4_lca.py','p4_study.py','p4_ui.mjs','p4.css','academy.py','academy_core.mjs','academy_task.mjs','academy_ui.mjs','academy.css','p2_study.py','p2_geometry.py','p2_process.py','p2_view.mjs','p2_ui.mjs','p2.css','p2_intake.py','flow_balance.mjs','engineering_model.mjs','facility_map.mjs','facility_paths.mjs','facility_board.js','facility_board.css','facility_scene.js','flow_canvas.js','link_session.mjs','link_plan.mjs','link_ui.js','links.css']
ASSETS += ['city.mjs', 'city_desk.py', 'desk_checks.mjs', 'desk.js', 'desk.css', 'city_evidence.py']
SHOTS += ['city-home.png','city-mobile-tr.png','city-results.png']

TESTS += ['test_city.CityTests.'+name for name in (
    'test_combined_preview_is_atomic',
    'test_joint_invalid_digits_and_limits',
    'test_joint_reject_injection_or_missing_source',
    'test_joint_conflict_and_historical_link',
    'test_capacity_binding_and_revision_replay',
    'test_capacity_growth_and_grid_costs',
    'test_capacity_zero_daily_does_not_issue_plan',
    'test_capacity_approved_copy_recomputes_only_inputs')]
CHECKS[-1:-1] = [
    'Shared editor rejects underflow and fractional years and keeps both draft sections',
    'Facility and city labels and decimal drafts survive three locales and nine widths',
    'Zero capital blocks every split and cancellation preserves both parts of the revision',
    'A shared revision displays every design split and the first year of excess demand',
    'Both CSV downloads and the exported profile refer to the same reviewed city revision',
    'Undo and redo recalculate facility bottlenecks and city totals together']
TESTS += ['test_city.CityTests.test_startup_guard']
ASSETS += ['studio_downloads.mjs','../../studios/download_sync.mjs']
ASSETS += ['capacity_ui.js','capacity_proposal.py','dispatch_ui.js','network_dispatch.py','network_dispatch.mjs',
           'network_audit.py','dispatch_gate.py','verify_dispatch.mjs',
           'landfill_link.py','landfill_link.mjs','site_ui.js','landfill_audit.py','verify_landfill.mjs','landfill_gate.py',
           'workshop.py','workshop.js','workshop.css','workshop_gate.py','verify_workshop.mjs',
           'folio.py','folio.ts','folio_export.py','folio_ui.js','folio_audit.py','folio_gate.py','verify_folio.mjs',
           'regional.py','regional.ts','regional_ui.js','regional_audit.py','regional_gate.py','verify_regional.mjs',
           'capital.py','capital.ts','capital_ui.js','capital_audit.py','capital_gate.py','verify_capital.mjs',
           'life_cycle.py','life_cycle.ts','impact_ui.js','life_audit.py','life_gate.py','verify_life.mjs']
ASSETS += ['capacity.mjs','studio_startup.mjs','startup_checks.mjs']
SHOTS += ['capacity-editor.png','capacity-results.png','capacity-mobile-tr.png']

TESTS += ['test_routing.RoutingTests.'+name for name in (
    'test_declared_mass_and_cost_once','test_no_clipping_or_automatic_reassignment',
    'test_joint_site_calendar_and_shared_exit','test_unresolved_is_not_recovery',
    'test_missing_invalid_and_incompatible_inputs','test_exact_shape_source_and_count',
    'test_six_gates_and_yield_endpoints','test_zero_load_and_closed_gate',
    'test_tiny_share_and_decimal_comma','test_atomic_preview_cancel_and_revision_lock',
    'test_ordinary_city_edit_recomputes_history','test_recovery_full_history_and_v1',
    'test_forged_history_and_wrong_header','test_independent_replay_detects_modified_download',
    'test_growth_and_synthetic_profile_remain_separate','test_boundary_and_decimal_csv_agree',
    'test_bounded_minimum_and_below','test_micro_share_on_closed_gate',
    'test_open_outlet_sensitivity_is_separate','test_disposal_calendar_switch')]
CHECKS[-1:-1] = [
    'Keyboard opens a blank routing editor and invalid allocation, intake and underflow are refused',
    'Routing inputs preserve labels and decimal drafts in three locales and nine layouts',
    'Unknown outlets distinguish known duty from conditional disposal without pricing or reassignment',
    'Three requested gate loads survive a shortfall and cancellation, then the approved revision prices both legs once',
    'Joint demand and gate changes retain historical values and undo and redo recalculate the full network',
    'Routing flow and annual tables are keyboard reachable without page overflow in all nine layouts',
    'Actual routing downloads bind the recovery file and CSV and restore future edits into a separate project']
ASSETS += ['routing.mjs','route_ui.js','routing_export.py','routing_evidence.py','route_checks.mjs','test_routing.py']
SHOTS += ['routes-editor.png','routes-mobile-tr.png','routes-results.png','routes-uncertain.png']


TESTS += ['test_flow.FlowTests.'+name for name in (
    'test_separate_gate_and_whole_city_cost',
    'test_water_elements_and_parallel_dry_inventory',
    'test_full_dry_closure_and_eight_parts',
    'test_exact_quality_and_strict_refusal',
    'test_receiver_micro_shortfall',
    'test_outlets_not_counted_twice',
    'test_over_and_unknown_both_reported',
    'test_closed_line_still_accepts_gate_feed',
    'test_zero_capture',
    'test_zero_demand_has_no_ratio_or_cost',
    'test_reject_input_without_changing_project',
    'test_component_shape_closure_and_names',
    'test_preview_cancel_stale_and_repeat',
    'test_city_edit_fork_and_recompute',
    'test_route_edit_cannot_orphan_line',
    'test_restore_future_only_and_old_table',
    'test_reject_forged_future_with_valid_checksum',
    'test_tampered_rows_and_other_source',
    'test_other_gate_uses_own_calendar',
    'test_decimal_limit_matches_fixed_reference')]
CHECKS[-1:-1] = [
    'Sorting editor opens from keyboard and exposes a bad wet split or hidden element total without losing draft',
    'Two-component drafts and dry fractions remain labelled at three widths in all locales',
    'A refused lot remains unpriced until explicit redirection and approval of the capped receiver',
    'Sorting outputs and parallel ledgers have labelled keyboard regions in all nine layouts',
    'Closing a sorting line transfers feed once to bypass and undo restores the receiver',
    'Both verified CSVs match the downloaded V3 history and a restored line can be removed and undone']
ASSETS += ['flow.mjs','flow_ui.js','flow_evidence.py','flow_checks.mjs','test_flow.py']
SHOTS += ['flow-editor.png','flow-results-tr.png','flow-mobile-tr.png']

TESTS += ['test_tail.TailTests.'+name for name in (
    'test_selected_feed_and_network_are_distinct',
    'test_water_dry_elements_and_biodegradable_partitions',
    'test_near_saturated_biodegradable_feed_retains_trace_solids',
    'test_known_cost_includes_each_leg_and_power_once',
    'test_mixture_uses_dry_mass_and_proportional_intake',
    'test_excess_can_be_routed_without_reusing_primary_delivery',
    'test_all_or_none_diversion_and_no_implicit_recovery',
    'test_inclusive_quality_boundaries_and_separate_refusal',
    'test_absent_nitrogen_does_not_qualify',
    'test_calendar_and_exact_capacity_boundary',
    'test_zero_capacity_and_unresolved_paths_are_exclusive',
    'test_unresolved_volume_uncertainty_carries_forward',
    'test_airspace_exhaustion_differs_from_reserve_warning',
    'test_exact_airspace_and_then_one_micro_cubic_metre_short',
    'test_multiple_overloads_do_not_hide_unknown_mass',
    'test_diversion_can_resolve_old_common_overload',
    'test_prior_open_outlets_are_replaced_only_for_this_gate',
    'test_decimal_disposal_limit_survives_no_change_in_mass',
    'test_zero_city_mass_does_not_erase_surface_water',
    'test_optional_treatment_boundary_does_not_change_network_prices',
    'test_invalid_settings_cannot_issue_preview',
    'test_preview_is_atomic_cancel_and_conflict_protected',
    'test_binding_survives_rate_edits_and_rejects_reassignment',
    'test_city_change_undo_redo_fork_and_export',
    'test_history_upgrade_restore_and_legacy_exports',
    'test_wrong_version_and_rehashed_future_forgery_are_rejected',
    'test_all_tables_reject_tampered_cells_and_foreign_files')]
TESTS += ['test_tail_water.TailWaterTests.'+name for name in (
    'test_annual_fluxes_carry_and_treatment_price',
    'test_area_changes_depth_conversion_but_preserves_external_water',
    'test_dry_period_depletes_storage_without_negative_drainage',
    'test_initial_excess_drains_and_collection_is_applied_once',
    'test_capacity_exact_and_shortfall',
    'test_zero_net_recharge_has_no_false_bypass_or_cod',
    'test_cod_transfer_at_recovery_endpoints',
    'test_near_endpoints_and_long_storage_sequence',
    'test_invalid_shape_days_ranges_and_impossible_cod',
    'test_nonconsecutive_or_outside_horizon_refused')]
TESTS += ['test_tail_report.ReportTests.'+name for name in (
    'test_private_archive_rebuilds_in_three_languages',
    'test_calendar_peaks_and_reserve',
    'test_exact_whole_volume_does_not_gain_a_cubic_metre',
    'test_refused_mass_excluded_and_untrusted_labels_escaped',
    'test_stale_or_tampered_study_never_packs',
    'test_archive_corruption_and_language_mismatch',
    'test_approval_required_and_old_ticket_blocked')]
CHECKS[-1:-1] = [
    'Keyboard opens an empty residual editor and invalid moisture, C/N and treatment fractions focus the source field',
    'Residual draft preserves decimal commas, eligible components and labelled water inputs in nine layouts',
    'A quality refusal leaves the requested organic mass unassigned and blocks cost until the user revises the draft',
    'Approval separates receiver and water costs and distinguishes reserve failure from airspace exhaustion',
    'Material, network, airspace and water ledgers have labelled keyboard regions in all nine layouts',
    'Zero receiving capacity restores the original disposal cost and undo recovers the accepted mix',
    'All three downloaded residual tables bind every row to the approved V4 history, revision and price year',
    'The approved residual report downloads as a complete ZIP archive',
    'Reopening the V4 copy reproduces the future plan and reversible removal preserves the sorting line',
    'The 100 t/day example previews the same balances and cancellation leaves session copies unchanged']
ASSETS += ['city_format.py', 'network_example.mjs', 'tail.mjs', 'tail_ui.js', 'tail_evidence.py', 'tail_water.mjs',
 'tail_water_evidence.py', 'tail_report.py', 'tail_checks.mjs', 'test_tail.py', 'test_tail_water.py',
 'test_tail_report.py']
SHOTS += ['tail-editor.png', 'tail-mobile-tr.png', 'tail-results-tr.png', 'tail-water.png']

TESTS += ['test_plant.PlantTests.'+name for name in (
    'test_accepted_feed_wet_balance_and_whole_city_closure',
    'test_atom_and_air_units_independent_of_apparent_water_loss',
    'test_blend_uses_one_oxidation_fraction_on_combined_dry_elements',
    'test_signed_reaction_water_and_negative_oxygen_rejection',
    'test_air_power_and_pad_equality_then_real_shortfall',
    'test_whole_windrows_use_open_days_and_both_end_clearances',
    'test_added_water_cost_and_no_credit_for_site_water',
    'test_zero_loss_and_entire_product_screened',
    'test_all_accessible_solids_lost_leaves_no_gross_product',
    'test_trace_retained_solids_and_screen_complement_survive_replay',
    'test_return_leg_and_sale_are_the_only_example_price_changes',
    'test_storage_carries_to_inclusive_buyer_window_before_overflow',
    'test_no_buyer_failed_quality_and_zero_capacity_stay_distinct',
    'test_empty_city_can_release_stock_without_issuing_a_baseline',
    'test_receiver_refusal_has_no_conversion_or_fictitious_sales',
    'test_exact_sale_limit_and_one_microtonne_open',
    'test_incremental_credit_survives_rounding_of_city_total',
    'test_unresolved_rejects_persist_in_stress_case_after_plant_closes',
    'test_returned_mass_advances_reserve_warning_and_withholds_full_year',
    'test_product_returns_can_overload_an_initially_feasible_disposal_site',
    'test_all_limits_visible_even_when_site_is_full_and_outlet_uncertain',
    'test_large_windrow_count_keeps_the_last_partial_row',
    'test_water_exchange_guard_does_not_hide_a_real_trace_addition',
    'test_preview_cancel_and_stale_ticket_do_not_replace_approved_inputs',
    'test_receiver_gate_and_price_year_are_pinned_until_removal',
    'test_invalid_inputs_refused_by_editor_and_decimal_replay',
    'test_old_copies_restore_without_implied_conversion',
    'test_v5_redo_survives_restore_and_supports_previous_exports',
    'test_rehashed_foreign_receiver_in_future_and_derived_fields_rejected',
    'test_tables_bind_each_year_and_reject_changed_claims_and_source')]
TESTS += ['test_plant_report.CompostReportTests.'+name for name in (
    'test_minimum_pickup_and_storage_are_separate',
    'test_pickup_sizing_brute_force_in_kg',
    'test_missing_buyer_and_ineligible_years',
    'test_no_reuse_of_capacity_before_production',
    'test_break_even_requires_issued_prices_and_sales',
    'test_multilingual_archive_matches_approved_downloads',
    'test_non_water_archive_and_escaped_source',
    'test_extra_missing_corrupt_and_stale_members',
    'test_stale_study_and_different_recovery_document')]
CHECKS[-1:-1] = [
    'Keyboard opens a blank compost editor and invalid moisture, windrow geometry and buyer dates focus the offending field',
    'Compost and buyer inputs retain labels, decimal commas and quality choice in nine layouts',
    'Removing a buyer or failing the quality requirement prevents sales and unresolved returns block pricing',
    'Approved conversion closes wet mass and stock and charges returned material once against the residual baseline',
    'All compost ledgers expose twenty years in labelled keyboard regions across nine layouts',
    'Previewing a scenario without a buyer removes sales and cancellation keeps the approved revision',
    'Insufficient land withholds net cost and undo restores the approved plant and buyer',
    'Both compost CSVs bind every year to the V5 recovery copy, revision and price year',
    'The approved compost report downloads as a complete ZIP archive',
    'Reopening the downloaded V5 copy restores the approved balances before a decision to save',
    'Redo repeats the land constraint and reversible compost removal preserves the residual plan',
    'The synthetic compost example previews the same balances and cancellation preserves session copies']
ASSETS += ['plant.mjs', 'outlet.mjs', 'plant_example.mjs', 'plant_ui.js', 'plant_checks.mjs', 'plant_evidence.py',
 'outlet_evidence.py', 'plant_report.py', 'storage_plan.py', 'test_plant.py', 'test_plant_report.py']
ASSETS += ['test_buyer_impact.py', 'buyer_impact.py', 'local_module.py', 'split_ad.py', 'split_ad.mjs', 'split_service.py', 'split_audit.py', 'verify_split.mjs', 'investment_service.py', 'investment_audit.py', 'verify_investment.mjs', 'municipal_service.py', 'municipal_html.py', 'municipal_tables.py', 'municipal_audit.py', 'verify_municipal.mjs', 'report_capacity.py', 'capacity_checks.py', 'report_intent.py', 'report_intent_checks.py', 'report_assistant.py', 'report_review.py', 'assistant_audit.py', 'verify_assistant.mjs', 'secondary_outlet.py', 'secondary_outlet_audit.py', 'verify_secondary_outlet.mjs', 'outlet_quotes_audit.py', 'quote_browser_checks.mjs', 'quote_ranges.py', 'quote_ranges_audit.py', 'verify_quote_ranges.mjs', 'needs_ui.js', 'outlet_needs.py', 'outlet_needs_audit.py', 'verify_outlet_needs.mjs', 'reservation.py', 'reservation_ui.js', 'reservation_audit.py', 'verify_reservation.mjs', 'reservation_term.py', 'term_ui.js', 'term_audit.py', 'verify_term.mjs']
ASSETS += ['reservation_timing.py', 'timing_ui.js', 'timing_audit.py', 'verify_timing.mjs']
ASSETS += ['ledger_check.py','ledger_ui.js','ledger_audit.py','verify_ledger.mjs','methane_ui.js','methane_service.py','methane_comparison.py','methane_published.py','alpha_ridge_audit.py','alpha_ridge_302.json','alpha_ridge_in_place.json','verify_methane_comparison.mjs','reservation_brief.py','brief_html.py','brief_ui.js','brief_audit.py','verify_brief.mjs','reservation_regret.py', 'regret_ui.js', 'regret_audit.py', 'verify_regret.mjs']
TESTS += ['test_buyer_impact.BuyerImpactTests.'+name for name in ['test_exact_annual_cost_bridge', 'test_approved_recovery_and_undo_redo', 'test_preview_cancel_and_stale_conflict', 'test_changed_source_and_invalid_history', 'test_calendar_storage_and_rollover', 'test_cost_withheld_but_mass_visible', 'test_tiny_credit_survives_rounding', 'test_reject_tampered_results_and_requests']]
SHOTS += ['plant-editor.png', 'plant-mobile-tr.png', 'plant-results-tr.png', 'plant-blocked.png']

def need(ok,label):
    if not ok:raise ValueError(label)
def sha(raw):return sha256(raw).hexdigest()
def read(p,limit=8*1024*1024):
    need(p.is_file() and not p.is_symlink() and 0<p.stat().st_size<=limit,'Missing or oversized Studio evidence '+p.name);return p.read_bytes()
def downstream_evidence(b, r, parent):
    from tail_evidence import verify_tail
    from tail_report import verify_report
    from city_format import read_history
    for item, ref in zip(r['tailResults'], r['tailLayout'], strict=True):
        need(ref['labels'] == 0 and item['language'] == ref['language'] and item['width'] == ref['width']
             and 0 < item['scrollWidth'] <= item['clientWidth'] <= ref['width'] and item['regions'] == 5
             and item['rows'] == [2, 12, 20, 20, 20], 'Residual editor or results layout')
    files = [read(b/('downloads/OpenEnviro_Residual'+s))
             for s in ('.oecity', '_Years.csv', '_Ledger.csv', '_Water.csv', '.zip')]
    hashes = list(map(sha, files))
    need(hashes == r['tailFiles'], 'Residual downloads')
    card, years, ledger, water, report = files
    saved = read_history(card)
    current = saved['current']
    expected = {'allowed': [False, True],
     'bypass': '50',
     'capacity': '15',
     'cover': '10',
     'days': '300',
     'density': '0.8',
     'distance': '30',
     'end': '2050',
     'excess': '0',
     'fallback': 'common',
     'fee': '12',
     'gate': 'A',
     'kind': 'synthetic',
     'maxCN': '30',
     'minCN': '10',
     'moisture': '60',
     'names': ['Fibre', 'Organics'],
     'receiver': 'Organics 02',
     'reject': '100',
     'reserve': '10',
     'source': 'Synthetic · 2031',
     'space': '500000',
     'specific': '20',
     'spill': 'common',
     'start': '2031',
     'tariff': '0.15',
     'version': 1,
     'water': {'area': '10000',
               'capacity': '6',
               'cod': '1000',
               'collection': '90',
               'days': '300',
               'drain': '50',
               'evap': '300',
               'external': '0',
               'fee': '3',
               'initial': '0',
               'rain': '800',
               'recovery': '80',
               'removal': '90',
               'runoff': '25',
               'specific': '2',
               'storage': '500',
               'tariff': '0.15',
               'transfer': '50'}}
    need(current['doc']['revision'] == 23 and current['doc']['parameters'] == parent['doc']['parameters']
         and current['flow'] == parent['flow'] and current['routing'] == parent['routing']
         and current['tail'] == expected and saved['past'][-1]['doc']['revision'] == 20
         and saved['past'][-1]['flow'] == parent['flow'] and 'tail' not in saved['past'][-1]
         and len(saved['future']) == 1 and saved['future'][0]['doc']['revision'] == 22
         and saved['future'][0]['tail'] == dict(expected, capacity='0'), 'Residual current and redo fixture')
    tables = {'tail-years': years, 'tail-ledger': ledger, 'tail-water': water}
    data = {op[5:]: verify_tail(card, raw, op) for op, raw in tables.items()}
    need([x['rows'] for x in data.values()] == [20, 100, 20], 'Residual row inventory')
    return dict(**data, hashes=hashes, layouts=18, report=verify_report(report, card, tables, 'en'))


def compost_evidence(b, r):
    from plant_evidence import verify_plant
    from plant_report import verify_plant_report
    from city_format import read_history
    for result, ref in zip(r['plantResults'], r['plantLayout'], strict=True):
        need(ref['labels'] == 0 and result['language'] == ref['language'] and result['width'] == ref['width']
             and 0 < result['scrollWidth'] <= result['clientWidth'] <= ref['width']
             and result['regions'] == 7 and result['rows'] == [20]*7, 'Compost editor or results layout')
    files = [read(b/('downloads/OpenEnviro_Compost'+suffix)) for suffix in
             ('.oecity', '_Process.csv', '_Market.csv', '.zip')]
    card, process, market, report = files
    hashes = list(map(sha, files))
    need(hashes == r['plantFiles'], 'Compost downloads')
    history = read_history(card)
    parent = read_history(read(b/'downloads/OpenEnviro_Residual.oecity'))['current']
    active = history['current']
    expected = dict(version=1, kind='synthetic', source='Synthetic · 2031', gate='A', receiver='Organics 02',
                    loss='40', moisture='40', screen='10', density='0.5', active='30', cure='20', reduction='50',
                    support='25', base='4', top='2', height='2', length='50', aisle='3', end='5', land='3000',
                    oxygen='23.15', airDensity='1.2', factor='2', hours='12', fan='4000', specific='0.4',
                    storage='100', outlet='common', distance='20', waterRate='2',
                    buyer=dict(name='Grower 03', source='Synthetic pickup · 2031', start='2031', end='2050',
                               capacity='2200', price='20', quality=True))
    copied = dict(parent, doc=dict(parent['doc'], id=active['doc']['id']))
    need(history['past'][-1] == copied and active['doc']['id'] != parent['doc']['id']
         and active == dict(copied, doc=dict(copied['doc'], revision=26), plant=expected)
         and history['future'] == [dict(active, doc=dict(active['doc'], revision=25),
                                       plant=dict(expected, land='0'))], 'Compost parent, active and redo revisions')
    a = verify_plant(card, process, 'plant-process')
    m = verify_plant(card, market, 'plant-market')
    result = verify_plant_report(report, card, process, market, 'en')
    need(a['rows'] == m['rows'] == 20 and result['tables'] == 8, 'Compost annual inventory')
    return dict(process=a, market=m, hashes=hashes, report=result, layouts=18)


# The saved name is separate from Chromium's suggested name. Several exports
# share a filename but must retain different GUIDs and independent raw bytes.
STUDIO_FILES = [
    'OpenEnviro_Study.zip', 'decision-feasible.json', 'decision-infeasible.json',
    'process-compost.json', 'process-ad.json', 'process-wte.json',
    'process-pyrolysis.json', 'process-gasification.json', 'OpenEnviro_Portfolio.json',
    'OpenEnviro_Portfolio_Accounting.json', 'OpenEnviro_Portfolio_Planner.json',
    'OpenEnviro_Portfolio_Sizes.json', 'OpenEnviro_Portfolio_Finance.json',
    'OpenEnviro_Annual_Finance.csv', 'OpenEnviro_City.openenviro',
    'OpenEnviro_City.oeprofile.json', 'OpenEnviro_City.oecity',
    'OpenEnviro_Allocations.csv', 'OpenEnviro_Capacity.csv',
    'OpenEnviro_Capacity.oeprofile.json', 'OpenEnviro_Capacity.openenviro',
    'OpenEnviro_Routing.oecity', 'OpenEnviro_Routing.csv',
    'OpenEnviro_Flow.oecity', 'OpenEnviro_Flow_Years.csv', 'OpenEnviro_Flow_Ledger.csv',
    'OpenEnviro_Residual.oecity', 'OpenEnviro_Residual_Years.csv',
    'OpenEnviro_Residual_Ledger.csv', 'OpenEnviro_Residual_Water.csv', 'OpenEnviro_Residual.zip',
    'OpenEnviro_Compost.oecity', 'OpenEnviro_Compost_Process.csv',
    'OpenEnviro_Compost_Market.csv', 'OpenEnviro_Compost.zip',
]


def verify_downloads(browser, entries):
    folder = browser/'downloads'
    need(folder.is_dir() and not folder.is_symlink() and
         {f.name for f in folder.iterdir()} == set(STUDIO_FILES), 'Studio download inventory')
    need(isinstance(entries, list) and len(entries) == len(STUDIO_FILES), 'Studio download count')
    seen = set()
    for file, row in zip(STUDIO_FILES, entries, strict=True):
        name = file
        if file.startswith('decision-'):
            name = 'OpenEnviro_Decision.json'
        elif file.startswith('process-'):
            name = 'OpenEnviro_Process.json'
        elif file in ('OpenEnviro_Capacity.oeprofile.json', 'OpenEnviro_Capacity.openenviro'):
            name = file.replace('Capacity', 'City')
        raw = read(folder/file)
        guid = row['guid']
        need(isinstance(guid, str) and guid.strip() and guid not in seen and
             all(type(row[k]) is int for k in ('received', 'total', 'bytes')) and
             row['total'] in (0, len(raw)) and row == dict(guid=guid, file=file, filename=name,
                 state='completed', received=len(raw), total=row['total'], bytes=len(raw), sha256=sha(raw)),
             'Studio download completion or bytes differ for '+file)
        seen.add(guid)
    return len(seen)


def verify(out):
    out=Path(out);tests=read(out/'tests.json');n=optimizer_identities(tests,TESTS);b=out/'browser';rr=read(b/'report.json');r=json.loads(rr)
    need(r['schemaVersion']==1 and r['status']=='PASS' and r['scope']=='SCIENTIFIC_STUDIO_LOCAL_REAL_BROWSER' and r['checks']==CHECKS and r['externalRequests']==r['uncaughtExceptions']==0 and bool(r['browser']),'Studio real-browser acceptance')
    completed = verify_downloads(b, r['downloads'])
    need(r['assetHashes']=={k:sha(read(HERE/k)) for k in ASSETS},'Studio source hashes')
    need(r['screenshots']=={k:sha(read(b/k)) for k in SHOTS},'Studio screenshot hashes')
    for k in SHOTS:need(read(b/k)[:8]==b'\x89PNG\r\n\x1a\n','PNG screenshot')
    need(len(r['layout'])==9,'Studio responsive inventory')
    for item,(language,width) in zip(r['layout'],[(l,w) for l in ('en','tr','de') for w in (320,768,1280)],strict=True):
        need(item['language']==language and item['width']==width and 0<item['scrollWidth']<=item['clientWidth']<=width and item['controls']>=12 and item['minHeight']>=44,'Studio responsive dimensions')
    need(len(r['decisionLayout'])==9,'Decision responsive inventory')
    for item,(language,width) in zip(r['decisionLayout'],[(l,w) for l in ('en','tr','de') for w in (320,768,1280)],strict=True):
        need(item['language']==language and item['width']==width and 0<item['scrollWidth']<=item['clientWidth']<=width and item['controls']>=7 and item['minHeight']>=44,'Decision responsive dimensions')
    need(len(r['processLayout'])==9,'Process responsive inventory')
    for item,(language,width) in zip(r['processLayout'],[(l,w) for l in ('en','tr','de') for w in (320,768,1280)],strict=True):
        need(item['language']==language and item['width']==width and 0<item['scrollWidth']<=item['clientWidth']<=width and item['controls']>=10 and item['minHeight']>=44,'Process responsive dimensions')
    need(len(r['thermalLayout'])==9,'Thermal responsive inventory')
    for item,(language,width) in zip(r['thermalLayout'],[(l,w) for l in ('en','tr','de') for w in (320,768,1280)],strict=True):
        need(item['language']==language and item['width']==width and 0<item['scrollWidth']<=item['clientWidth']<=width and item['controls']>=14 and item['minHeight']>=44,'Thermal responsive dimensions')
    for key,minimum in [('conversionLayout',12),('portfolioLayout',25),('accountingLayout',45),('plannerLayout',30),('sizeLayout',24),('financeLayout',40),('cityLayout',20),('capacityLayout',28),('routeLayout',38),('flowLayout',36),('tailLayout',42),('plantLayout',33)]:
        need(len(r[key])==9,'Additional responsive inventory '+key)
        for item,(language,width) in zip(r[key],[(l,w) for l in ('en','tr','de') for w in (320,768,1280)],strict=True):
            need(item['language']==language and item['width']==width and 0<item['scrollWidth']<=item['clientWidth']<=width and item['controls']>=minimum and item['minHeight']>=44,'Additional responsive dimensions '+key)
    need(all(x['labels']==0 for x in r['cityLayout']),'City labels')
    need(all(x['labels']==0 for x in r['capacityLayout']) and r['capacityWidths']==[320,768,1280],'Capacity labels or tables')
    need(all(x['labels']==0 for x in r['routeLayout']),'Routing labels')
    for item,ref in zip(r['routeResults'],r['routeLayout'],strict=True):
        need(item['language']==ref['language'] and item['width']==ref['width'] and
             0<item['scrollWidth']<=item['clientWidth']<=ref['width'] and
             item['tables']==[3,20] and item['regions']==2,'Routing result layout')
    file=read(b/'downloads/OpenEnviro_Routing.oecity',1048576)
    routing=verify_routing(file,read(b/'downloads/OpenEnviro_Routing.csv'))
    routed=parse(file.split(b'\n',2)[2])
    now=routed['current']
    need(routing['hashes']==r['routeFiles'] and routing['revision']==15 and
         routing['gates']==3 and routing['years']==20 and routing['firstLimit'] is None and
         now['doc']['parameters']['basePopulation']['value']==100000 and
         now['doc']['parameters']['annualPopulationGrowth']['value']==0 and
         now['doc']['parameters']['baseWasteRate']['value']==1 and
         now['routing']==dict(version=1,kind='synthetic',source='Synthetic A/B/C · 50/30/20',
             days='365',rate='20',capacity='80',priceYear='2031',freight='0.1',
             sites=[dict(share=a,mode=m,days='365',capacity=c,km=k,fee='10',onward='5',**{'yield':y})
             for a,m,c,k,y in [('50,0','sort','60','10','40'),('30','sort','40','20','20'),
                               ('20','transfer','20','30','')]]) and
         len(routed['future'])==1 and routed['future'][0]['routing']['sites'][2]['capacity']=='19'
         and routed['future'][0]['doc']['parameters']['basePopulation']['value']==110000,
         'Routing active and future fixture')
    for item,ref in zip(r['flowResults'],r['flowLayout'],strict=True):
        need(ref['labels']==0 and item['language']==ref['language'] and item['width']==ref['width']
             and 0<item['scrollWidth']<=item['clientWidth']<=ref['width'] and item['regions']==4
             and item['rows']==[2,12,20,2],'Sorter editor or results layout')
    card,years,ledger=(read(b/('downloads/OpenEnviro_Flow'+suffix)) for suffix in ('.oecity','_Years.csv','_Ledger.csv'))
    hashes=list(map(sha,(card,years,ledger)))
    need(hashes==r['flowFiles'],'Sorter downloads')
    annual=verify_flow(card,years,True)
    inventory=verify_flow(card,ledger,False)
    line=parse(card.split(b'\n',2)[2])
    active=line['current']
    expected=dict(version=1,kind='synthetic',source='Synthetic · 60/40',gate='A',speed='4',hours='10',
                  availability='100',receiver='Mill 01',limit='6570',purity='90',distance='25',fee='4',
                  target='0',excess='common',bypass='common',reject='common',
                  parts=[dict(name='Fibre',share='60,0',water='20',pick='80',C='40',H='6',O='35',N='1',P='0.5',S='0.5',bio='50'),
                         dict(name='Organics',share='40',water='50',pick='10',C='45',H='6',O='38',N='3',P='0.5',S='0.5',bio='75')])
    need(annual['revision']==20 and annual['years']==annual['rows']==20 and inventory['rows']==100
         and active['routing']==now['routing'] and active['doc']['parameters']==now['doc']['parameters']
         and active['flow']==expected and len(line['future'])==1
         and line['future'][0]['flow']==dict(expected,hours='0'),'Sorter current and redo fixture')
    flow=dict(years=annual,ledger=inventory,hashes=hashes,layouts=18)
    tail=downstream_evidence(b,r,active)
    plant=compost_evidence(b,r)
    capacity=verify_capacity(*(read(b/('downloads/OpenEnviro_'+name)) for name in
        ('Capacity.openenviro','Capacity.oeprofile.json','Allocations.csv','Capacity.csv')))
    need(r['capacityFiles']==capacity['hashes'],'Capacity file hashes')
    city=verify_city(read(b/'downloads/OpenEnviro_City.openenviro'),
                     read(b/'downloads/OpenEnviro_City.oeprofile.json'))
    recovery=read(b/'downloads/OpenEnviro_City.oecity',1048576)
    magic,checksum,body=recovery.split(b'\n',2)
    data=parse(body)
    profile=parse(read(b/'downloads/OpenEnviro_City.oeprofile.json'))
    need(magic==b'OE-CITY/1' and checksum==sha(body).encode() and
         set(data)=={'current','past','future'} and not data['future'] and
         data['current']==dict(doc=profile['base'],facility=profile['draft']) and
         [s['doc']['revision'] for s in data['past']]==[3,4] and
         [s['doc']['parameters']['basePopulation']['value'] for s in data['past']]==[5000,10000] and
         all(s['facility'] is None and s['doc']['id']==profile['base']['id'] for s in data['past'])
         and r['cityRecovery']==sha(recovery),'City recovery history differs')
    city['recoverySha256']=sha(recovery)
    need(r['cityArchive']==city['archiveSha256'] and r['cityProfile']==city['profileSha256'],
         'City exports differ')
    raw=read(b/'downloads/OpenEnviro_Study.zip');need(r['bundleSha256']==sha(raw),'Actual downloaded bytes differ')
    # PR42B's independent numerical and source/manifest verifier replays the public fixture.
    result=verify_bundle(raw);need(result['status']=='PASS' and result['profileSha256']==sha(read(out/'fixtures/profile.oeprofile.json')) and result['archiveSha256']==sha(read(out/'fixtures/baseline.openenviro')),'Actual browser ZIP fixture identity')
    decision=verify_decisions(raw,read(b/'downloads/decision-feasible.json'),read(b/'downloads/decision-infeasible.json'));need(r['decisionSha256']=={'feasible':decision['feasibleSha256'],'infeasible':decision['infeasibleSha256']},'Decision download hashes differ')
    process=verify_processes(raw,read(b/'downloads/process-compost.json'),read(b/'downloads/process-ad.json'));need(r['processSha256']=={'compost':process['compostSha256'],'ad':process['adSha256']},'Process download hashes differ')
    thermal=verify_thermal(raw,read(b/'downloads/process-wte.json'));need(r['thermalSha256']==thermal['thermalSha256'],'Thermal download hash differs')
    pyro=read(b/'downloads/process-pyrolysis.json');gas=read(b/'downloads/process-gasification.json');portfolio=read(b/'downloads/OpenEnviro_Portfolio.json')
    conversion=verify_conversions(raw,pyro,gas);need(r['conversionSha256']=={k:conversion[k+'Sha256'] for k in ('pyrolysis','gasification')},'Conversion download hashes differ')
    joint=verify_joint(raw,portfolio,dict(compost=read(b/'downloads/process-compost.json'),ad=read(b/'downloads/process-ad.json'),wte=read(b/'downloads/process-wte.json'),pyrolysis=pyro,gasification=gas));need(r['portfolioSha256']==joint['portfolioSha256'],'Portfolio download hash differs')
    accounting=verify_accounting(raw,portfolio,read(b/'downloads/OpenEnviro_Portfolio_Accounting.json'));need(r['accountingSha256']==accounting['accountingSha256'],'Accounting download hash differs')
    planner=verify_planner(raw,portfolio,read(b/'downloads/OpenEnviro_Portfolio_Accounting.json'),read(b/'downloads/OpenEnviro_Portfolio_Planner.json'));need(r['plannerSha256']==planner['plannerSha256'],'Planner download hash differs')
    sizes=verify_sizes(raw,read(b/'downloads/OpenEnviro_Portfolio_Planner.json'),read(b/'downloads/OpenEnviro_Portfolio_Sizes.json'))
    need(r['sizesSha256']==sizes['sizesSha256'],'Size comparison download hash differs')
    finance=verify_finance(raw,read(b/'downloads/OpenEnviro_Portfolio_Sizes.json'),
                           read(b/'downloads/OpenEnviro_Portfolio_Finance.json'),
                           read(b/'downloads/OpenEnviro_Annual_Finance.csv'))
    need(r['financeSha256']==finance['financeSha256'] and r['financeCsvSha256']==finance['csvSha256'],
         'Finance download hashes differ')
    return dict(status='PASS',scope='READ_ONLY_SCIENTIFIC_STUDIO',completedDownloads=completed,plant=plant,tail=tail,flow=flow,routing=routing,routeLayouts=len(r['routeLayout']),routeResults=len(r['routeResults']),capacity=capacity,capacityLayouts=len(r['capacityLayout']),city=city,cityLayouts=len(r['cityLayout']),financeLayouts=len(r['financeLayout']),finance=finance,pythonTests=n,browserTasks=len(CHECKS),layouts=len(r['layout']),decisionLayouts=len(r['decisionLayout']),decision=decision,processLayouts=len(r['processLayout']),process=process,thermalLayouts=len(r['thermalLayout']),thermal=thermal,conversionLayouts=len(r['conversionLayout']),conversion=conversion,portfolioLayouts=len(r['portfolioLayout']),portfolio=joint,accountingLayouts=len(r['accountingLayout']),accounting=accounting,plannerLayouts=len(r['plannerLayout']),planner=planner,sizeLayouts=len(r['sizeLayout']),sizes=sizes,screenshots=len(SHOTS),assetHashes=r['assetHashes'],bundleSha256=r['bundleSha256'],testSha256=sha(tests),browserSha256=sha(rr),scientificAcceptance='NOT_ASSERTED',projectWritten=False)
