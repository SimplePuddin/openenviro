"""OpenEnviro Python SDK: environmental engineering calculation models."""

from ._version import __version__
from .errors import OpenEnviroError, ValidationError
from .population import PopulationProjection, project_population
from .waste import WasteAllocation, allocate_waste, daily_waste
from .annual_waste import (
    AnnualWasteInput, AnnualWasteResult, AnnualWasteRow, WasteSchedule, WasteTotals,
    calculate_landfill_schedule, calculate_landfill_year, project_landfill_schedule,
)

__all__ = [
    "__version__", "OpenEnviroError", "ValidationError", "PopulationProjection",
    "project_population", "WasteAllocation", "allocate_waste", "daily_waste",
    "AnnualWasteInput", "AnnualWasteResult", "AnnualWasteRow", "WasteSchedule", "WasteTotals",
    "calculate_landfill_schedule", "calculate_landfill_year", "project_landfill_schedule",
]

from .fleet import (
    HCSInput, HCSResult, SCSInput, SCSResult, TransferInput, TransferRoute,
    TransferRouteResult, TransferNetworkResult, calculate_hcs, calculate_scs,
    calculate_transfer, calculate_transfer_network,
)
from .compost import (
    CompostMaterial, CompostComponent, CompostMixResult, CompostAmendment,
    ConditioningResult, AerobicMaterial, AerationSettings, AerationComponent,
    AerationResult, calculate_compost_mix, sakarya_compost_feed, sakarya_wood_chips,
    solve_moisture_target, solve_cn_target, solve_water_target, solve_joint_targets,
    calculate_compost_aeration, sakarya_aerobic_materials,
)
from .compost_facility import (
    WindrowGeometryInput, WindrowGeometryResult, WindrowCapacityInput,
    WindrowCapacityResult, CompostYieldInput, CompostYieldResult, CompostFacilityInput,
    CompostFacilityResult, CompostPadResult, calculate_windrow_geometry,
    calculate_windrow_capacity, calculate_compost_yield, calculate_compost_facility,
)

__all__ += [
    "HCSInput", "HCSResult", "SCSInput", "SCSResult", "TransferInput", "TransferRoute",
    "TransferRouteResult", "TransferNetworkResult", "calculate_hcs", "calculate_scs",
    "calculate_transfer", "calculate_transfer_network", "CompostMaterial", "CompostComponent",
    "CompostMixResult", "CompostAmendment", "ConditioningResult", "AerobicMaterial",
    "AerationSettings", "AerationComponent", "AerationResult", "calculate_compost_mix",
    "sakarya_compost_feed", "sakarya_wood_chips", "solve_moisture_target", "solve_cn_target",
    "solve_water_target", "solve_joint_targets", "calculate_compost_aeration",
    "sakarya_aerobic_materials", "WindrowGeometryInput", "WindrowGeometryResult",
    "WindrowCapacityInput", "WindrowCapacityResult", "CompostYieldInput", "CompostYieldResult",
    "CompostFacilityInput", "CompostFacilityResult", "CompostPadResult",
    "calculate_windrow_geometry", "calculate_windrow_capacity", "calculate_compost_yield",
    "calculate_compost_facility",
]

from .landfill import (
    LandfillCapacityInput, LandfillCapacityYear, LandfillGeometryInput, LandfillSizingInput,
    calculate_landfill_capacity, calculate_landfill_capacity_schedule, calculate_landfill_geometry,
    landfill_section_at_height, landfill_volume_between_heights, landfill_volume_below_height,
    calculate_landfill_lifts, calculate_landfill_sizing, compare_landfill_sizing_heights, landfill_fill_height,
)
from .landfill_gas import (
    BuswellMaterial, LandfillGasWasteYear, NORMAL_MOLAR_VOLUME, calculate_buswell,
    sakarya_landfill_materials, landgem_first_year_factor, project_landfill_gas,
)
from .methane import (
    MethaneManagementAssumptions, MethaneManagementChange, EnergyRecoveryAssumptions,
    calculate_methane_management, project_methane_management, calculate_energy_recovery,
    calculate_integrated_energy_recovery, project_energy_recovery,
)
from .climate import (
    ClimateAssumptions, ClimateFlows, ClimateAnnualOverride, ClimateScenario, BIOGENIC_METHANE_GWP,
    calculate_climate_impact, project_climate_impact, compare_climate_scenarios,
)
from .gas_scenario import GasScenarioInput, calculate_gas_scenario

__all__ += [
    'LandfillCapacityInput','LandfillCapacityYear','LandfillGeometryInput','LandfillSizingInput',
    'calculate_landfill_capacity','calculate_landfill_capacity_schedule','calculate_landfill_geometry',
    'landfill_section_at_height','landfill_volume_between_heights','landfill_volume_below_height',
    'calculate_landfill_lifts','calculate_landfill_sizing','compare_landfill_sizing_heights','landfill_fill_height',
    'BuswellMaterial','LandfillGasWasteYear','NORMAL_MOLAR_VOLUME','calculate_buswell','sakarya_landfill_materials',
    'landgem_first_year_factor','project_landfill_gas','MethaneManagementAssumptions','MethaneManagementChange',
    'EnergyRecoveryAssumptions','calculate_methane_management','project_methane_management','calculate_energy_recovery',
    'calculate_integrated_energy_recovery','project_energy_recovery','ClimateAssumptions','ClimateFlows',
    'ClimateAnnualOverride','ClimateScenario','BIOGENIC_METHANE_GWP','calculate_climate_impact',
    'project_climate_impact','compare_climate_scenarios','GasScenarioInput','calculate_gas_scenario',
]

from .landfill_phases import (
    LandfillPhaseYear, landfill_longitudinal_volume, landfill_position_at_volume,
    landfill_phase_end_years, calculate_landfill_phases, evaluate_landfill_phase_scenario,
)
__all__ += ['LandfillPhaseYear','landfill_longitudinal_volume','landfill_position_at_volume',
            'landfill_phase_end_years','calculate_landfill_phases','evaluate_landfill_phase_scenario']

from .city_scenario import (
    CityProjection, CityScenario, CityEngineeringSettings, CitySimulationResult,
    CityFleetResult, CityCompostResult, CityLandfillResult, simulate_city,
    CITY_SCENARIO_SCHEMA_VERSION, MAX_CITY_OPERATING_YEARS,
)
__all__ += ['CityProjection','CityScenario','CityEngineeringSettings','CitySimulationResult',
            'CityFleetResult','CityCompostResult','CityLandfillResult','simulate_city',
            'CITY_SCENARIO_SCHEMA_VERSION','MAX_CITY_OPERATING_YEARS']

from .leachate import (
    LEACHATE_LIMITS, calculate_water_balance, calculate_leachate_loads,
    screen_leachate_treatment,
)
__all__ += ['LEACHATE_LIMITS', 'calculate_water_balance', 'calculate_leachate_loads',
            'screen_leachate_treatment']

from .mrf import MRF_LIMITS, MRF_ELEMENTS, calculate_mrf, estimate_mrf_revenue
__all__ += ['MRF_LIMITS', 'MRF_ELEMENTS', 'calculate_mrf', 'estimate_mrf_revenue']

from .anaerobic_digestion import calculate_anaerobic_digestion
from .ad_mrf_link import calculate_ad_from_mrf
from .ad_record import make_ad_record, replay_ad_record, parse_ad_json
__all__ += ['calculate_anaerobic_digestion', 'calculate_ad_from_mrf',
            'make_ad_record', 'replay_ad_record', 'parse_ad_json']

from .waste_to_energy import calculate_waste_to_energy
from .wte_record import make_wte_record, replay_wte_record, parse_wte_json
__all__ += ['calculate_waste_to_energy', 'make_wte_record', 'replay_wte_record', 'parse_wte_json']

from .thermal_conversion import calculate_pyrolysis, calculate_gasification
__all__ += ['calculate_pyrolysis', 'calculate_gasification']
from .thermal_record import make_thermal_record, replay_thermal_record, parse_thermal_json
__all__ += ['make_thermal_record', 'replay_thermal_record', 'parse_thermal_json']

from .facility_network import FACILITY_NETWORK_VERSION, validate_facility_network, make_thermal_facility_network
__all__ += ['FACILITY_NETWORK_VERSION', 'validate_facility_network', 'make_thermal_facility_network']

from .waste_stream import stream_totals, split_stream
__all__ += ['stream_totals', 'split_stream']
