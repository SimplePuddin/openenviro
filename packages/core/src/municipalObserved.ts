/** Published official statistics transcribed from a pinned Defra ODS workbook.
 * Collection and treatment scopes remain separate. These are reported tonnes,
 * not an independently measured site inventory or a landfill design input.
 * Data: Defra/WasteDataFlow, Open Government Licence v3.0. Code: MIT.
 */
const source = {
  id:'gb-milton-keynes-2024-25-defra-ods-v1',
  publisher:'Department for Environment, Food & Rural Affairs (Defra)',
  dataset:'Local Authority Collected Waste Statistics — Local Authority data',
  publicationUrl:'https://www.gov.uk/government/statistics/local-authority-collected-waste-management-annual-results/local-authority-collected-waste-management-annual-results-202425',
  workbookUrl:'https://assets.publishing.service.gov.uk/media/69c68a6578ca1aa5a63609c3/LA_and_Regional_Spreadsheet_2024-25.ods',
  workbookSha256:'81884b926434a1064f127b93aec466b9bb1017c892e5ddafb2f951dd8a36bf86',
  workbookBytes:2141218,
  contentXmlSha256:'5b93082b0e67b602d36a8406afd46f78e57af32967d7351bca8cf4632fac2f42',
  released:'2026-03-31',accessed:'2026-12-08',
  rawWorkbookVerified:true,
  licence:'OGL-3.0',
  licenceUrl:'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
  attribution:'Contains public sector information from Defra (WasteDataFlow), licensed under the Open Government Licence v3.0.',
  licenceExclusionsApply:true,
} as const
const identity = {
  authority:'Milton Keynes Council',onsCode:'E06000042',authorityType:'Unitary',region:'South East',country:'England',
  financialYear:'2024-25',periodStart:'2024-04-01',periodEnd:'2025-03-31',
} as const
const household = {
  scope:'HOUSEHOLD_EX_NI192',sheet:'Table_1',row:3582,
  identityCells:{financialYear:'A3582',onsCode:'C3582',authority:'E3582'},
  tonnes:{total:116098,recycled:73375,dryRecycled:35515,organicRecycled:37860,notRecycled:42723,regularNotRecycled:28362,civicNotRecycled:6622,otherNotRecycled:6320,estimatedRejects:1419,landfilled:null},
  cells:{total:'H3582',recycled:'I3582',dryRecycled:'J3582',organicRecycled:'K3582',notRecycled:'L3582',regularNotRecycled:'M3582',civicNotRecycled:'N3582',otherNotRecycled:'O3582',estimatedRejects:'P3582'},
} as const
const nonHouseholdCollected = {
  scope:'NON_HOUSEHOLD_COLLECTED',sheet:'Table_1',row:3582,
  tonnes:{total:6442,recycled:4606,notRecycled:1836,estimatedRejects:null},
  cells:{total:'Q3582',recycled:'R3582',notRecycled:'S3582',estimatedRejects:'T3582'},
  missing:{estimatedRejects:{display:'-',storedValue:0,meaning:'Unavailable, not zero'}},
} as const
const allLocalAuthorityCollected = {
  scope:'ALL_LA_COLLECTED_INCLUDING_NON_HOUSEHOLD',sheet:'Table_1',row:3582,
  tonnes:{total:122540,recycled:77981,notRecycled:44560,estimatedRejects:1419},
  cells:{total:'G3582',recycled:'U3582',notRecycled:'V3582',estimatedRejects:'W3582'},
} as const
const allLocalAuthorityManaged = {
  scope:'ALL_LA_COLLECTED_INCLUDING_NON_HOUSEHOLD',sheet:'Table_2',row:1305,
  identityCells:{financialYear:'A1305',onsCode:'D1305',authority:'F1305'},
  tonnes:{landfilled:488,incinerationWithEnergyRecovery:42563,incinerationWithoutEnergyRecovery:12,recycledComposted:77981,other:1497,total:122540,intermediateInput:60941},
  cells:{landfilled:'H1305',incinerationWithEnergyRecovery:'I1305',incinerationWithoutEnergyRecovery:'J1305',recycledComposted:'K1305',other:'L1305',total:'M1305',intermediateInput:'N1305'},
  intermediateIsAdditionalTerminalCategory:false,
} as const
const h=household.tonnes,n=nonHouseholdCollected.tonnes,c=allLocalAuthorityCollected.tonnes,m=allLocalAuthorityManaged.tonnes
const terminalCategorySum=m.landfilled+m.incinerationWithEnergyRecovery+m.incinerationWithoutEnergyRecovery+m.recycledComposted+m.other
const record = {
  kind:'openenviro-municipal-observed',schemaVersion:1,status:'PUBLISHED_STATISTICS_WORKBOOK_VERIFIED',
  unit:'metric tonnes',source,identity,household,nonHouseholdCollected,allLocalAuthorityCollected,allLocalAuthorityManaged,
  unitEvidence:{
    table1:'Table_1!G4:W4 explicitly label their masses as tonnes.',
    table2:'Table_2 headers do not print a unit. Tonnes are corroborated by the identical authority/year total and recycled masses in Table_1 and the national/regional magnitude and treatment definitions in the official publication, sections 5 and 6. Do not describe the unit as a literal Table_2 label.',
    publicationUrl:source.publicationUrl,
    methodologyUrl:'https://www.gov.uk/government/statistics/local-authority-collected-waste-management-annual-results/local-authority-collected-waste-management-in-england-methodological-summary-202425',
    qualification:'Published reported amounts include estimated or apportioned downstream treatment; this is not independent field measurement.',
  },
  checks:{
    householdRecyclingComponentsSumTonnes:h.dryRecycled+h.organicRecycled,
    householdRecyclingComponentsMinusPublishedTonnes:h.dryRecycled+h.organicRecycled-h.recycled,
    householdCategoriesSumTonnes:h.recycled+h.notRecycled,
    householdCategoriesMinusPublishedTotalTonnes:h.recycled+h.notRecycled-h.total,
    householdNotRecycledComponentsSumTonnes:h.regularNotRecycled+h.civicNotRecycled+h.otherNotRecycled+h.estimatedRejects,
    householdNotRecycledComponentsMinusPublishedTonnes:h.regularNotRecycled+h.civicNotRecycled+h.otherNotRecycled+h.estimatedRejects-h.notRecycled,
    collectionScopeTotalTonnes:h.total+n.total,
    collectionScopeTotalMinusPublishedTonnes:h.total+n.total-c.total,
    allCollectedCategoriesSumTonnes:c.recycled+c.notRecycled,
    allCollectedCategoriesMinusPublishedTotalTonnes:c.recycled+c.notRecycled-c.total,
    terminalCategorySumTonnes:terminalCategorySum,
    terminalCategoriesMinusPublishedTotalTonnes:terminalCategorySum-m.total,
    intermediateInputExcludedFromTerminalSum:true,
    balancingAdjustmentTonnes:0,
  },
  notes:[
    {locator:'Notes!B7',meaning:'Reported by local authorities through quarterly WasteDataFlow returns.'},
    {locator:'Notes!B17; Notes!B28',meaning:'Recycling includes reuse and composting and excludes rejected material. Organic recycling is not a finished compost yield.'},
    {locator:'Notes!B25',meaning:'Reported landfilled waste includes material rejected from recycling.'},
    {locator:'Table_2!A1371',meaning:'Other includes unspecified treatment and process or moisture loss; it is not an additional landfill category.'},
    {locator:'Table_2!A1373',meaning:'Intermediate plants process waste before final treatment. Their input overlaps the final categories.'},
    {locator:'Notes!B31',meaning:'Collected and managed totals can differ because waste can be stockpiled.'},
    {locator:'Notes!B35',meaning:'A dash denotes unavailable information. A displayed dash must not be interpreted as a numeric zero.'},
    {locator:'Metadata!B6',meaning:'The licence retains its exclusions, including any separately identified third-party rights.'},
  ],
  limits:[
    'These are published reported statistics, not independent field measurements. Some downstream destinations can be apportioned or estimated.',
    'Household waste (ex-NI 192) and all local authority collected waste have different denominators. The 488 tonnes landfilled belongs to the latter scope only.',
    'The household landfill tonnage is not supplied by these rows and remains null. Non-recycled household waste must not be relabelled landfill.',
    'Published whole-tonne categories total one tonne more than the published all-waste total. Both are retained without a balancing adjustment.',
    'Intermediate treatment input is an overlapping process measure and is excluded from the terminal category sum.',
    'No site geometry, available capacity, density, cover, reserve, gas, emissions, costs or external scientific acceptance is inferred.',
    'The separate PR05A rounded Table 6 reference and its hypothetical scenario retain their original version and assumptions.',
  ],
} as const

function freezeDeep<T>(value:T):T{
  if(value&&typeof value==='object'){
    for(const child of Object.values(value))freezeDeep(child)
    Object.freeze(value)
  }
  return value
}
const verifiedRecord=freezeDeep(record)
/** An immutable, JSON-safe source snapshot; no supplied assumptions or storage. */
export function municipalObservedRecord(){return verifiedRecord}
