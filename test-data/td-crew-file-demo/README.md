# Practice data for the crew-file demo

These files are practice data. They are not a real tower survey.

The photos are stand-ins for the pictures a crew would measure. The Dispatcher does not upload the photos. The Dispatcher uploads the four JSON files. Each JSON file was built with the app's Export crew file function (`buildCrewTowerFile`).

Plan name: VR114 TEST. Homes: KLRU, KABQ, KSKX, and Added KABQ. Refuel: KTCC. Route: VR114.

The four files are:

- `CrewTowers_VR114-TEST_VR114_kskx-pra.json` — KSKX, sortie 1, 2 towers (120 ft and 145 ft)
- `CrewTowers_VR114-TEST_VR114_kabq-pra.json` — KABQ, sortie 1, 2 towers (190 ft and 210 ft)
- `CrewTowers_VR114-TEST_VR114_added-pr.json` — Added KABQ, tagged KABQ sortie 2, 1 tower (188 ft)
- `CrewTowers_VR114-TEST_VR114_klru-pra.json` — KLRU, sortie 1, 3 towers (132 ft, 160 ft, and 175 ft)

That is 8 towers. The 190 ft tower and the 188 ft tower are about 20 meters apart, in two different crew files, so the duplicate check can see them.

The photos in `photos/` match those eight towers. Each picture says PRACTICE DATA - NOT A REAL TOWER and shows the height.

## Before you upload

1. Open the app and go to Air Force Report Form.
2. Select a mission, or create one and name it PRACTICE VR114.
3. Fill the header. Set the mission number to `VR114-TEST`. Set the route to `VR114`. Set a date. Fill the other required header fields.
4. Press Save on that form.
5. If you want the Who has reported list, this mission must use the saved VR114 TEST flight plan from Team Dispatch. Associate that flight plan with this mission. The list only marks a sortie when the saved plan has that home field and that sortie number.

## Upload the crew files

Upload one JSON file at a time. Use the crew-file control on the Air Force Report Form. Do not upload the JPEG photos here.

1. Upload `CrewTowers_VR114-TEST_VR114_kskx-pra.json`. The page should say the file was added. Tower count is 2.
2. Upload `CrewTowers_VR114-TEST_VR114_kabq-pra.json`. Tower count is 4.
3. Upload `CrewTowers_VR114-TEST_VR114_added-pr.json`. Tower count is 5. A pair appears under Possible duplicate towers: the 190 ft KABQ tower and the 188 ft Added KABQ tower. Leave both in place for this practice run.
4. Upload `CrewTowers_VR114-TEST_VR114_klru-pra.json`. Tower count is 8.
5. Upload `kabq-pra` again. The page should reject it because that export was already uploaded.

Who has reported, when the saved plan has these homes and sortie numbers:

- KSKX sortie 1: file received
- KABQ sortie 1: file received
- KABQ sortie 2: file received (this is the Added KABQ file; the export tag uses the home field KABQ)
- KLRU sortie 1: file received

Any other sortie on the plan stays not received.

## Forms

The form buttons follow route order.

1. Press Form 1 of 2 (towers 1–6). Those are the first six towers along the route.
2. Press Form 2 of 2 (towers 7–8). Form 2 starts at tower 7.
3. The page says New Mexico Wing supplies this report. Crew names are not printed on the form.

## Export

1. Open Export Reported Data.
2. Select the PRACTICE VR114 mission.
3. Press Generate & Download PDF.
4. The page should say it downloaded 2 Air Force forms. The file names end in `_form1_` and `_form2_`.

## Content pack

On the same Export Reported Data page, use ForeFlight content pack. Upload the mission pack ZIP once, review the preview, and download the updated pack. That one update uses the combined tower coordinates. Skip this step if you have no pack ZIP.

## Clear the practice data

Clear All Data, in the left sidebar, erases every flight plan, team plan, mission, and tower in this browser. That includes a real VR114 TEST survey if it is stored here.

Use Clear All Data only in a browser that holds nothing but this practice run.

If this browser also holds the real VR114 TEST survey, do not press Clear All Data. Leave the PRACTICE VR114 mission as it is, or use a different browser for the practice upload.
