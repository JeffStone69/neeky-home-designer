# Australian residential electrical and smart-home standards

Design-aid reference for Neeky Home Designer. It is not a substitute for the licensed standards, a licensed electrician, or certifier sign-off.

**Australian standards design aid — verify with a licensed electrician/certifier.**

## How NHD uses each label

| Label | In the app |
| --- | --- |
| **MANDATORY** | Compliance **error** |
| **RECOMMENDATION / GUIDANCE** | Advisory **warning** |
| **INDUSTRY CONVENTION** | Default mounting height or placement only. Never flagged as non-compliant. |
| **UNVERIFIED** | Not hard-coded as a rule |

Heights are AFFL (above finished floor level) unless stated. Checks are derived from the current plan. They are not a saved schema key. Schema stays 7. Optional fitting `mountH` may be omitted; a missing value uses the default for that kind.

## AS/NZS 3000:2018 Wiring Rules (Amd 2:2021, Amd 3:2023)

| Item | Value | Label | Clause |
| --- | --- | --- | --- |
| Domestic switchboard front clearance | ≥ 0.60 m | MANDATORY | 2.10.2.2.1(b)(i) |
| Main switch operating height | ≤ 2.0 m AFFL | MANDATORY | 2.3.3.4(a) |
| Switchboard above sinks or cooking appliances | Prohibited | MANDATORY | 2.10.2.5(b) |
| Switchboard in bath/shower zones | Prohibited | MANDATORY | 2.10.2.5(d) |
| Switchboard in a corridor cupboard | Doors sealed against smoke | MANDATORY | 2.10.2.5(h) — NHD warning |
| GPO/switch on a wet floor | ≥ 0.30 m AFFL | MANDATORY | 6.2.4.2, 6.2.4.3 |
| Socket or switch in Zone 0/1 | Not permitted | MANDATORY | 6.2.4 |
| Open socket in Zone 2 | Not permitted (shaver outlet excepted) | MANDATORY | 6.2.4.2 |
| Switch in Zone 2 | ≥ 0.30 m and IPX4 | MANDATORY / warning for IPX4 | 6.2.4.3, 6.2.4.1 |
| Sink/basin Zone 2 | 0.15 m from rim, 0.40 m above | MANDATORY | 6.2.2 |
| Laundry tub Zone 2 | 0.50 m from rim | MANDATORY | 6.2.2 |
| Shower Zone 1 / 2 | 1.2 m / +0.6 m from wall outlet | MANDATORY | 6.2.2 |
| Socket or switch within 150 mm of an open cooktop | Prohibited | MANDATORY | 4.7.3 |
| Cooktop isolator within 2 m | Should | RECOMMENDATION | 4.7.1 note |
| Residential GPO height | 300–450 mm typical | INDUSTRY CONVENTION | trade practice |
| Light switch height | 1000–1200 mm typical | INDUSTRY CONVENTION | trade practice |
| Kitchen bench GPO ≥ 150 mm above the top | Clause not independently confirmed | UNVERIFIED | — |
| Gas meter numeric distance | No verified AS/NZS 3000 figure | UNVERIFIED | — |

NHD draws a 600 mm domestic clear zone in front of the switchboard when the electrical layer is on.

## AS/CA S009:2020 customer cabling

| Item | Value | Label | Clause |
| --- | --- | --- | --- |
| Conductive customer cable vs LV, indoor | ≥ 50 mm or a durable barrier | MANDATORY | 16.3.1, Table G1 |
| Cable sheath as a barrier | Does not count | MANDATORY | 16.3.1 Note 2 |
| Alongside plumbing | 50 mm | RECOMMENDATION | 9.2.1 Note 1 |
| Gas, flammable liquids, hot water > 60 °C | ≥ 150 mm except crossings / cavities / barrier | MANDATORY | 9.2.2 |
| Indoor crossing distance | Not verified | UNVERIFIED | — |
| NBN NTD GPO | Within 1000 mm of the NTD | Provider spec — NHD warning | nbn FTTP location guide |

NHD treats a data point as the NTD for that 1.0 m check. Parallel runs closer than the limit are flagged. Crossings are left alone.

## Smoke alarms — AS 3786-2014 and Queensland law

QLD deadline for dwellings: 1 January 2027.

| Item | Requirement | Label |
| --- | --- | --- |
| Photoelectric, interconnected | Required | MANDATORY (QLD) |
| Each bedroom; hallway or path between bedrooms and the rest of the storey | Required | MANDATORY (QLD) |
| ≥ 300 mm from a ceiling/wall corner | Required | MANDATORY (QLD) |
| ≥ 300 mm from a light fitting | Required | MANDATORY (QLD) |
| ≥ 400 mm from an A/C vent or ceiling fan | Required | MANDATORY (QLD) — NHD has no vent or fan objects, so this is not checked |
| NCC detail beyond AS 3786 | Not verified here | UNVERIFIED |

## Batteries — AS/NZS 5139:2019

| Item | Value | Label |
| --- | --- | --- |
| Habitable rooms | Not permitted | MANDATORY |
| ≥ 600 mm from an exit | Required | MANDATORY — 4.2.2.2 |
| ≥ 600 mm from a window | Required | MANDATORY — 4.2.2.2(c) |
| ≥ 600 mm from a non-associated appliance such as a HWS | Required | MANDATORY — 4.2.2.2(d) |
| Non-combustible barrier 600 mm each side and 900 mm above | Required beside a habitable room | MANDATORY — 4.2.4.2 — NHD warning note |
| Under-house location | ESV advises against | GUIDANCE |
| Gas meter distance | Distributor rules; no verified figure | UNVERIFIED |
| Inverter ventilation clearances | Manufacturer / AS/NZS 4777.1 not verified | UNVERIFIED |

NHD checks Solar equipment batteries and the Smart Home **Home battery** piece.

## Smart-home defaults (industry convention)

These are placement defaults only.

| Device | Default AFFL |
| --- | --- |
| Thermostat | 1.45 m |
| Video doorbell | 1.20 m |
| Indoor camera | 2.25 m |
| Outdoor camera | 2.70 m |
| Smart dimmer | 1.10 m (same as a light switch) |
| Smart plug | 0.30 m |
| EV charger | 1.20 m |
| Smart lock, blinds, inverter, battery | Existing catalog / manufacturer heights |

Schematic layer names (`E-POWR`, `E-LITE`, `E-DATA`, `E-SEC`, `E-HVAC`, `E-SOLR`, `E-FIRE`) are industry convention. No Australian standard mandates CAD layer names for a house plan.

## Sources

- AS/NZS 3000:2018 public text: https://dokumen.pub/as-nzs-30002018-wiring-rules-6nbsped-978-1-76035-993-5.html
- AS/NZS 3000:2018 Amd 2:2021: https://os-data-2.s3-ap-southeast-2.amazonaws.com/electrotraining-com-au/bundle10/as3000_amendment_2.pdf
- Amendment 3:2023: https://cet.asn.au/ecawa/news-insights/wiring-rules-amendment-3-has-been-released
- NSW wet-area switches and sockets: https://www.nsw.gov.au/housing-and-construction/compliance-and-regulation/electricians/electrical-standards-rules-and-notes/switches-and-sockets-wet-areas
- AS/CA S009:2020: https://www.jbhunter.edu.au/wp-content/uploads/2022/07/S009_2020.pdf
- nbn FTTP NTD location: https://www.nbnco.com.au/content/dam/nbnco2/2019/documents/business/fibre-collateral/nbn-ethernet-fttp-ntd-equipment-location-guide.pdf.coredownload.pdf
- QLD smoke alarms: https://www.fire.qld.gov.au/prepare/fire/smoke-alarms/faq
- ESV battery locations: https://www.energysafe.vic.gov.au/industry-guidance/renewable-energy/battery-energy-storage-systems/battery-energy-storage-system-installation-locations-and-clearance-requirements
- NSW battery standard changes: https://www.nsw.gov.au/housing-and-construction/compliance-and-regulation/electricians/electrical-standards-rules-and-notes/changes-to-battery-standard
