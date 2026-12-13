/** Canonical LF source-set hashes; identity is not scientific certification. */
export const PACKAGE_VERSION = '0.1.0-alpha.9';
export const BASE_COMMIT = '605cdbf202bc4d34adc406cd7e6b15ce60fd3fb84d3277ecbdf653dbc888e310';
const MATERIAL_ROUTING_SOURCES = {
  "biodegradability.ts": "9df2f61cb306a467b0f48f0c18e1de8d87fd4f4cd672e2761f325721ed742b52",
  "buswell.ts": "62488c10c58f389edb9664392f543f5e929be65e906720debf7a024adb31851a",
  "cityScenario.ts": "7797f24c8c9cb0f8118660ea15401feef3d9dbeef7f011e8589cc45ea09bed20",
  "climateImpact.ts": "848fb908640a92c1a4bedc9f60395da32783475a1194a7511c5e1c34dbed14a4",
  "compostAeration.ts": "fcaba075c69cada73ab5459476f89b33d7ed6ed2162088baffba8298214f1d94",
  "compostConditioning.ts": "62724548f0df3bc5a12eb250e617b1d26b4e2fc1ec062b52c83c38e99081d4bf",
  "compostFacility.ts": "43d315410942b942f8ce3b0d598b74ea68b07cad7509829c124cd594c540fd2d",
  "compostMix.ts": "d0c8fa012164342fd316eb0658967e13be69936b8ef61b8e8317582f16fa95a9",
  "compostScenario.ts": "7e043da83cf0a179d60ff485772b787e26609658f033478b382ffb969ed6bd18",
  "elementalComposition.ts": "470fd16325b9762e7512b585a78ca87e7bf2b97a6cdc1009833fa6c17503dadd",
  "energyRecovery.ts": "d26f51a381b939fe74e2c2bf5a97625faf740c1c2c1dad3743ac645315a396b1",
  "engineeringArchive.ts": "3577df35fd0750dc5c83ab58f0883a8db40e53ab832e877fc7c1bd64261aaa38",
  "engineeringIdentity.ts": "fe3a67656f6ab552460ad647d47882d72500c244d06f3de919eb4a14870729b1",
  "engineeringProject.ts": "9ae3fa98510fb11d4f6bbd7cc6984fa28fa0c133767facc0161d609763088478",
  "fleetComparison.ts": "735dd193650245eb16ae37d2d5277565ff64c01b68df1c9b2d57ab58cf504f8f",
  "fleetEconomics.ts": "e034f0198ef4474b43d8b8b4e8212dd87e44f32396653d88e98c2ce1e00d4374",
  "gasScenario.ts": "0d1a6726ec532db3e08e7b4ccaa1e7597b0aaeae87efdc9912d2728581e88ca1",
  "hcs.ts": "49f41e1a61b246b425746bb090c5c050f1363737a1b1ac12ff3c534373f9805c",
  "landfillCapacity.ts": "448f496a44cd5dab4b6f625a17e7bec7d38c250b55d993c07163147bf87b088d",
  "landfillGas.ts": "fb4d45ddb17b5937816c62c43e9c08cc37c33bd89dbeceadb710a9ed6b17a6ac",
  "landfillGeometry.ts": "82fbb199c56f203f395f6b0f741fc214ac74c34057baa71ae5e5fd012f95d6dd",
  "landfillPhases.ts": "6876a25f3cccb8995b330507ccc9cef1d0a6f34ab3e172903eea43be8699fd91",
  "landfillScenario.ts": "ac1aa4235a206aed2ea720cbd324ee900ed7b3cc5f4978cc35fe1e20f844862a",
  "landfillSizing.ts": "824060d67aeb4e2e814e53ec7c9dc6351ff39f26a9d6f6c3af86ede8693d5d6f",
  "landfillWaste.ts": "37e6a5197960ffc64e827afd34fc653fc27cac9b7eec5008389cce9c9484bfbe",
  "materialArchive.ts": "037124a68c27418c940d3a70b2bcb5f73abcebf27845e2431558b0779044ffe4",
  "materialCharacterization.ts": "52255b987937a89cf462d885fc56b7df41bb9c1fb783d514efddb12f5398086f",
  "materialIdentity.ts": "985db7a0a5581f7b773269ef9fbfee22d567216cd2a90103be9d11c48f721128",
  "materialLoad.ts": "125a37c4cc3290d2a210df9c5bebc5ba35b379ec1c136ef8f4ac9acad449ba1c",
  "materialProject.ts": "dcc48ea96c75ddac9c973baeef3c2f8bfdba9f1bc7fbcaeb516a62e882612555",
  "materialValidation.ts": "298d05d2a338b0e4fa4f0da33d3b1bbfc168a7cac4c869ab248cf9609533bb2d",
  "methaneManagement.ts": "dc55dc14ca007093054668de90d7fb60fda6a5b339e524a2f5456317da06b219",
  "operationsArchive.ts": "692f5b6587ac9c8823abdebdaad7a828dd14476b41bce945ad13f5a93f7eed84",
  "operationsIdentity.ts": "88dab6fe2a5a5be663e0c2c5ea4ab363435a5c090d65f0ae1efd98299d3f89c0",
  "operationsProject.ts": "b3c821178e5fb32dd6a20f34c4263c2227d5d71d070eeec7305720d40e048ffa",
  "projectArchive.ts": "e74c521d7528f9b1d1485750531b140c87308e570bcbacddd7ad8fc12f2b582a",
  "projectArchiveEnvelope.ts": "e4011553e7b61d9fa1640ba8803d1728a2150eca351554c0098af09b4cb1d806",
  "projectArchiveFormat.ts": "a7ba6dfcd1f912817ac88942bcd16bda05fe4d2ccf8ad05d8b33cac90c36c693",
  "projectContracts.ts": "e6e9f0813cb6ad50c58b722885e22c995b1e5289657a12397255d8d6b9065459",
  "projectDocument.ts": "8db9660683fd7af098bb10008d283227492d4a0fd09222b969811959cadedfae",
  "projectReplay.ts": "cd5f49b8959c8d9ccf7f09b728ce6f88e17d7aba79d39cf578997c4604cf4760",
  "projectSchema.ts": "938628b557c90cfc12ddcb17ad5165e82ee3c3153fed2cd00d256b464c497c0a",
  "projectTemplateBase.ts": "8b635eac5f283ae76af8c23b25642d3aed7fae6ee54b539e00678a4c01cc0a8b",
  "projectTemplates.ts": "8d0ab5814bec4a9fa71389c34e9c49e9c3a76335a51ce0a157ad43b857df9c3d",
  "scs.ts": "202c36f8d3b24963c75ff9b790f1572c0e768e1b7981dc6c8acab65bc702216e",
  "syntheticExpertDefaults.ts": "f299e3e2126bf47bb760da716a3fa6980a644ded5effd6fefca3e0ddf516dce3",
  "transfer.ts": "c8eaf2efffc8b5cede5daad0eb360985c2caae8c51df6cd376e95eca4a784d40",
  "transportArchive.ts": "227343e74566319aa804fab5fe449e883465b989593538f47e4df976f6f42c74",
  "transportIdentity.ts": "36f98920eaa2645060d93910007dcbac70ceccc76db19a80405bc0b9c5b35d9e",
  "transportLoad.ts": "83d7edbd75d8fbef04406b48567d93af16cc42f9c415f094e5bdf8adc7656ad4",
  "transportProject.ts": "dcb2e3227e84c33c7a84b781da654bfdcb5e819324696cd9b711c4850364c579",
  "transportRoutes.ts": "8b5c908d71492d40384c4b3dc79ea90fae0138c7b8f67751c0b659e6d827f7f6",
  "transportValidation.ts": "7b7d64224f3944ef6505690bae5c97e5716d45927ce65f0e6ecf275b1cf855a3",
  "wasteCharacterization.ts": "550832750b871b0a5932c5d031815cf8be732289e007020238d13797f5107b1e",
  "windrowGeometry.ts": "6c85de24b8445642095f307b3d4b80a0682be8a81c9877d5ae35090822666f74",
  "../../../tools/studios/material-routing.mjs": "f35ceb2008a70ebb61c435a33deb0fd05303a3f743568d35d8c5850d6210c74d",
  "../../connect/src/materialRoutingModels.mjs": "edff200913ca53a64281501f60c7be1cc1a28df23ea1212e6e332734c0071305"
};
const MATERIAL_DECISION_SOURCES = {...MATERIAL_ROUTING_SOURCES,
  "../../../tools/studios/material-decision.mjs": "b08f8d1e5b4c85ff39d93980ffb251301e86f1193e438669523365577ec41e28",
  "../../connect/src/materialDecisionModels.mjs": "ff39fe73e329a97b0be31f0ef927b2467ce92ba888d9ace1d1d39a832f2a1cff"
};
export const MODEL_SOURCES = {
  compare_material_routing: MATERIAL_DECISION_SOURCES,
  replay_material_decision: MATERIAL_DECISION_SOURCES,
  inspect_material_routing: MATERIAL_ROUTING_SOURCES,
  preview_material_routing: MATERIAL_ROUTING_SOURCES,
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
    "waste.ts": "2f7b267bcd192f8f781bbd217d89e8c66f396961765845e7562cae6b6d3b34df",
    "landfillWaste.ts": "37e6a5197960ffc64e827afd34fc653fc27cac9b7eec5008389cce9c9484bfbe",
    "checkedWaste.ts": "d6e027489a550595bc32868eeffb92aea67ae56ce24f3bdfd8496358bd3f8ef3",
    "../../connect/src/models.mjs": "76db0da3f1eac2aafab6b7354227c7c91c4cb4a44b4a1df464feadc134ec89e5"
  },
  "design_landfill": {
    "landfillGeometry.ts": "82fbb199c56f203f395f6b0f741fc214ac74c34057baa71ae5e5fd012f95d6dd",
    "landfillSizing.ts": "824060d67aeb4e2e814e53ec7c9dc6351ff39f26a9d6f6c3af86ede8693d5d6f"
  },
  "simulate_methane": {
    "landfillGas.ts": "fb4d45ddb17b5937816c62c43e9c08cc37c33bd89dbeceadb710a9ed6b17a6ac"
  },
  "explain_parameter": {
    "projectContracts.ts": "e6e9f0813cb6ad50c58b722885e22c995b1e5289657a12397255d8d6b9065459",
    "projectDependency.ts": "358927e5137a6787f137e1102b2cc365128aa7d1d7c446853d1b3440658f77c0",
    "../../connect/src/models.mjs": "76db0da3f1eac2aafab6b7354227c7c91c4cb4a44b4a1df464feadc134ec89e5",
    "projectNumeric.ts": "d8c52bb0f6549f4001854990f2af75cfeb17168082c35b924532d168c6dd0c99",
    "localizedNumber.ts": "db84af4df123d7196a29a3a6ba2a545b6dac54690884236afa7660132ccf1912",
    "checkedWaste.ts": "d6e027489a550595bc32868eeffb92aea67ae56ce24f3bdfd8496358bd3f8ef3"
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
  compare_material_routing: "sha256:031295ea1064406e22b08eb62895998cf89d8ad2b33f78473b56759207cdddc5",
  replay_material_decision: "sha256:031295ea1064406e22b08eb62895998cf89d8ad2b33f78473b56759207cdddc5",
  inspect_material_routing: "sha256:e0607601ab19c53e2f5b15934d1cb924695326252d66754d94f54b4b30a637a2",
  preview_material_routing: "sha256:e0607601ab19c53e2f5b15934d1cb924695326252d66754d94f54b4b30a637a2",
  "screen_city_thermal_alternative": "sha256:35e3f51e1bdde0ac58ff67372b794627ed58dfa05f7bd214a8d53b2f6d742103",
  "calculate_pyrolysis": "sha256:2ee84f2d6a275cb47e6f88adbf3bd92813a7e41a8ad1af938747939904758df0",
  "calculate_gasification": "sha256:2ee84f2d6a275cb47e6f88adbf3bd92813a7e41a8ad1af938747939904758df0",
  "validate_facility_network": "sha256:c2c6d306d19d9eb347ba07078b847d10d5325df9c4135db0d08f5007a90d3e28",
  "route_thermal_facility": "sha256:c26cc389f858ea625db5f6f89a9ae7422401f19bb729e7896e931407bbd5db7c",

  "calculate_waste_to_energy": "sha256:f13b755a5e6816103853ec6254506be2ee90d25378646a3c636aa07121ac35a2",
  "calculate_anaerobic_digestion": "sha256:2068dacf04eb5c534af0dde92d3dcdcb79ca8ebdc685c9969c7e37dd376e2a04",
  "project_population": "sha256:14c722b62d8b4330abddcccb5107e626ffd5ab4a4ca563d29ebdce10072846d3",
  "calculate_waste": "sha256:d250de53915400a12fbd3a0fae0653cb74417d9f9541b1e648269c87d8ad5240",
  "design_landfill": "sha256:3183e7a5ba7101b5a8e377c55a0deed57e75d9b82bf3ff6333ad6012930e63cd",
  "simulate_methane": "sha256:6a8939200642d944437ba24a98ef71ac22dc2cfcafd2379f2616fd5803b03b4a",
  "explain_parameter": "sha256:b5aff50263ed657b5afe8283f374917ea738a89d8e62f42e1dcbad29936e8bb4",
  "calculate_water_balance": "sha256:938d775b2f891bbd37a9b61c34794f2fbc9b0ee01e6b9c4f2659df75772e8a59",
  "calculate_leachate_loads": "sha256:938d775b2f891bbd37a9b61c34794f2fbc9b0ee01e6b9c4f2659df75772e8a59",
  "screen_leachate_treatment": "sha256:938d775b2f891bbd37a9b61c34794f2fbc9b0ee01e6b9c4f2659df75772e8a59",
  "calculate_mrf": "sha256:cb439b856fd24397aa92607a6939d9faae611a3f307c67723b4218345c7e4503",
  "estimate_mrf_revenue": "sha256:cb439b856fd24397aa92607a6939d9faae611a3f307c67723b4218345c7e4503"
};
