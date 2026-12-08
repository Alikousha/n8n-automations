// Register row + link to the archived original in Google Drive.
return $input.all().map((item, i) => {
  const c = $('Rechnung prüfen').itemMatching(i).json;
  const fileId = item.json.id;
  return {
    json: { ...c.row, 'Archiv-Link': fileId ? `https://drive.google.com/file/d/${fileId}/view` : '' },
    pairedItem: { item: i },
  };
});
