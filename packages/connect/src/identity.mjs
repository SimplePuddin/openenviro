/** Canonical LF source-set hashes; identity is not scientific certification. */
export const PACKAGE_VERSION = '0.1.0-alpha.7';
export const BASE_COMMIT = '605cdbf202bc4d34adc406cd7e6b15ce60fd3fb84d3277ecbdf653dbc888e310';
export const MODEL_SOURCES = {
  "screen_city_thermal_alternative": {"projectReplay.ts":"cd5f49b8959c8d9ccf7f09b728ce6f88e17d7aba79d39cf578997c4604cf4760","projectSchema.ts":"938628b557c90cfc12ddcb17ad5165e82ee3c3153fed2cd00d256b464c497c0a","projectContracts.ts":"e6e9f0813cb6ad50c58b722885e22c995b1e5289657a12397255d8d6b9065459","landfillWaste.ts":"37e6a5197960ffc64e827afd34fc653fc27cac9b7eec5008389cce9c9484bfbe","facilityNetwork.ts":"a2f31b7a6f71c869992ba4227915457620f5e5ed21059b7dc90c648a14028ebb","thermalConversion.ts":"7c6fab13253b6a922bb4f4a7a698da571f8763fb887785e4318a0fe7bac75adc","thermalRecord.ts":"886b7f9494707670dd0bfe0618d7375446595da8900e0d9356cbda159e63e386","thermalIdentity.ts":"ef019de296e8271a6ec8d911aad031f44fa738b3bd34cb5d5d97eaf3249f28fd","adRecord.ts":"5b59eab6de656cf2f064897b6eb5eead89e68a20d6d644f5c19115e17e4422cc","cityScenario.ts":"7797f24c8c9cb0f8118660ea15401feef3d9dbeef7f011e8589cc45ea09bed20","cityThermalAlternative.ts":"280c4e62aeb9df927713f8cc3423cf7bfccac462fcebd518b1a0a9fce5c23353"},
  "calculate_pyrolysis": {"thermalConversion.ts": "7c6fab13253b6a922bb4f4a7a698da571f8763fb887785e4318a0fe7bac75adc", "thermalRecord.ts": "886b7f9494707670dd0bfe0618d7375446595da8900e0d9356cbda159e63e386", "thermalIdentity.ts": "ef019de296e8271a6ec8d911aad031f44fa738b3bd34cb5d5d97eaf3249f28fd", "adRecord.ts": "5b59eab6de656cf2f064897b6eb5eead89e68a20d6d644f5c19115e17e4422cc"},
  "calculate_gasification": {"thermalConversion.ts": "7c6fab13253b6a922bb4f4a7a698da571f8763fb887785e4318a0fe7bac75adc", "thermalRecord.ts": "886b7f9494707670dd0bfe0618d7375446595da8900e0d9356cbda159e63e386", "thermalIdentity.ts": "ef019de296e8271a6ec8d911aad031f44fa738b3bd34cb5d5d97eaf3249f28fd", "adRecord.ts": "5b59eab6de656cf2f064897b6eb5eead89e68a20d6d644f5c19115e17e4422cc"},
  "validate_facility_network": {"facilityNetwork.ts": "a2f31b7a6f71c869992ba4227915457620f5e5ed21059b7dc90c648a14028ebb"},
  "route_thermal_facility": {"facilityNetwork.ts": "a2f31b7a6f71c869992ba4227915457620f5e5ed21059b7dc90c648a14028ebb", "thermalConversion.ts": "7c6fab13253b6a922bb4f4a7a698da571f8763fb887785e4318a0fe7bac75adc", "thermalRecord.ts": "886b7f9494707670dd0bfe0618d7375446595da8900e0d9356cbda159e63e386", "thermalIdentity.ts": "ef019de296e8271a6ec8d911aad031f44fa738b3bd34cb5d5d97eaf3249f28fd", "adRecord.ts": "5b59eab6de656cf2f064897b6eb5eead89e68a20d6d644f5c19115e17e4422cc"},

  "calculate_waste_to_energy": {"wasteToEnergy.ts": "703091a0a41b274c963b814d1e901243124480a21bd0ced211c620d380d27f81"},
  "calculate_anaerobic_digestion": {"anaerobicDigestion.ts": "969ca537624c995fd86b4dadaede44f9bf70258f239abd2fc61daa7192c558c2"},
  "project_population": {
    "population.ts": "3ce6a23f5632645ddf9bac4ce68f49a5cfffb2d56e3676612ade5e46430ecd4e"
  },
  "calculate_waste": {
    "waste.ts": "2f7b267bcd192f8f781bbd217d89e8c66f396961765845e7562cae6b6d3b34df"
  },
  "design_landfill": {
    "landfillGeometry.ts": "82fbb199c56f203f395f6b0f741fc214ac74c34057baa71ae5e5fd012f95d6dd",
    "landfillSizing.ts": "824060d67aeb4e2e814e53ec7c9dc6351ff39f26a9d6f6c3af86ede8693d5d6f"
  },
  "simulate_methane": {
    "landfillGas.ts": "fb4d45ddb17b5937816c62c43e9c08cc37c33bd89dbeceadb710a9ed6b17a6ac"
  },
  "explain_parameter": {
    "projectContracts.ts": "e6e9f0813cb6ad50c58b722885e22c995b1e5289657a12397255d8d6b9065459"
  },
  "calculate_water_balance": {
    "leachate.ts": "89c87635fe322ba1737d0d638e12badc140b6e0632b7764258b5d4d92269b1b4"
  },
  "calculate_leachate_loads": {
    "leachate.ts": "89c87635fe322ba1737d0d638e12badc140b6e0632b7764258b5d4d92269b1b4"
  },
  "screen_leachate_treatment": {
    "leachate.ts": "89c87635fe322ba1737d0d638e12badc140b6e0632b7764258b5d4d92269b1b4"
  },
  "calculate_mrf": {
    "mrf.ts": "5a71fcedbc92369427196d39971876c8a581b352de6d82a82a6ecf010891a73f"
  },
  "estimate_mrf_revenue": {
    "mrf.ts": "5a71fcedbc92369427196d39971876c8a581b352de6d82a82a6ecf010891a73f"
  }
};
export const MODEL_FINGERPRINTS = {
  "screen_city_thermal_alternative": "sha256:35e3f51e1bdde0ac58ff67372b794627ed58dfa05f7bd214a8d53b2f6d742103",
  "calculate_pyrolysis": "sha256:2ee84f2d6a275cb47e6f88adbf3bd92813a7e41a8ad1af938747939904758df0",
  "calculate_gasification": "sha256:2ee84f2d6a275cb47e6f88adbf3bd92813a7e41a8ad1af938747939904758df0",
  "validate_facility_network": "sha256:c2c6d306d19d9eb347ba07078b847d10d5325df9c4135db0d08f5007a90d3e28",
  "route_thermal_facility": "sha256:c26cc389f858ea625db5f6f89a9ae7422401f19bb729e7896e931407bbd5db7c",

  "calculate_waste_to_energy": "sha256:f13b755a5e6816103853ec6254506be2ee90d25378646a3c636aa07121ac35a2",
  "calculate_anaerobic_digestion": "sha256:2068dacf04eb5c534af0dde92d3dcdcb79ca8ebdc685c9969c7e37dd376e2a04",
  "project_population": "sha256:14c722b62d8b4330abddcccb5107e626ffd5ab4a4ca563d29ebdce10072846d3",
  "calculate_waste": "sha256:d7de68d9406f174a3d442220a2a6c7982ba0fbb12347b6138680e8c8523fcd53",
  "design_landfill": "sha256:3183e7a5ba7101b5a8e377c55a0deed57e75d9b82bf3ff6333ad6012930e63cd",
  "simulate_methane": "sha256:6a8939200642d944437ba24a98ef71ac22dc2cfcafd2379f2616fd5803b03b4a",
  "explain_parameter": "sha256:eedcbdc075819a8fb118da59ff25e95ba5d7b91079f1998c2b87016c8d81fff8",
  "calculate_water_balance": "sha256:938d775b2f891bbd37a9b61c34794f2fbc9b0ee01e6b9c4f2659df75772e8a59",
  "calculate_leachate_loads": "sha256:938d775b2f891bbd37a9b61c34794f2fbc9b0ee01e6b9c4f2659df75772e8a59",
  "screen_leachate_treatment": "sha256:938d775b2f891bbd37a9b61c34794f2fbc9b0ee01e6b9c4f2659df75772e8a59",
  "calculate_mrf": "sha256:cb439b856fd24397aa92607a6939d9faae611a3f307c67723b4218345c7e4503",
  "estimate_mrf_revenue": "sha256:cb439b856fd24397aa92607a6939d9faae611a3f307c67723b4218345c7e4503"
};
