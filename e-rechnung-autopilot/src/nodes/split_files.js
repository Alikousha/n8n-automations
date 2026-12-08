// One item per invoice file (PDF or XML) from the email or the upload form.
const out = [];
const items = $input.all();
items.forEach((item, i) => {
  const files = item.binary || {};
  for (const key of Object.keys(files)) {
    const f = files[key];
    const name = f.fileName || key;
    const ext = (f.fileExtension || name.split('.').pop() || '').toLowerCase();
    const mime = (f.mimeType || '').toLowerCase();
    const isPdf = ext === 'pdf' || mime.includes('pdf');
    const isXml = ext === 'xml' || mime.includes('xml');
    if (!isPdf && !isXml) continue;
    const from = item.json.from;
    out.push({
      json: {
        settings: item.json.settings,
        fileName: name,
        fileType: isPdf ? 'pdf' : 'xml',
        from: typeof from === 'string' ? from : (from?.text || from?.value?.[0]?.address || 'Upload-Formular'),
        subject: item.json.subject || '',
      },
      binary: { file: f },
      pairedItem: { item: i },
    });
  }
});
return out;
