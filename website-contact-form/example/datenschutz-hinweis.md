# Datenschutz-Hinweis zum Kontaktformular (Vorlage)

**English:** German template text for the privacy page that `kontakt.html` links to, plus a list of what this workflow really stores. Not legal advice.

> Dies ist eine Vorlage und keine Rechtsberatung. Bitte an den eigenen Betrieb anpassen und prüfen lassen. Alles in `[eckigen Klammern]` ersetzen oder löschen.

## Was der Workflow speichert

| Ort | Daten | Wie lange |
|---|---|---|
| Gmail-Postfach des Inhabers | Name, E-Mail, Firma, Anliegen, Nachricht | Bis Sie die E-Mail löschen |
| n8n-Ausführungsprotokoll (nur fehlgeschlagene Ausführungen) | Alle Formularfelder und die HTTP-Kopfzeilen der Anfrage (je nach Reverse Proxy auch die IP-Adresse, dazu der Browsertyp) | n8n-Standard: 14 Tage (`EXECUTIONS_DATA_MAX_AGE=336` Stunden) |
| Google Sheets (nur wenn *Log to Sheet* aktiv ist) | Eingangszeit, Name, E-Mail, Firma, Anliegen, Nachricht | Bis Sie die Zeile löschen |
| Zähler im Workflow (max. 30 pro Stunde) | Nur Stunde und Anzahl, keine Personendaten | Wird beim ersten Eintrag einer neuen Stunde überschrieben |

Erfolgreiche Ausführungen, auch bei Spam und ungültigen Eingaben, bewahrt n8n nicht auf. Zusätzlich können Webserver und Reverse Proxy eigene Logs führen.

**Voreinstellung im Workflow:** Unter *Settings* steht *Save successful production executions* auf *Do not save*. Wer das auf *Save* ändert oder den Workflow vor dieser Änderung importiert hat, speichert auch alle erfolgreichen Anfragen im Protokoll. Fehlgeschlagene Ausführungen bleiben zur Fehlersuche gespeichert, bis n8n sie löscht.

## Textvorlage für `datenschutz.html`

### Kontaktformular

Wenn Sie uns über das Kontaktformular schreiben, verarbeiten wir Ihren Namen, Ihre E-Mail-Adresse, das gewählte Anliegen, Ihre Nachricht und, falls angegeben, Ihre Firma. Technisch bedingt können dabei auch Ihre IP-Adresse und Angaben zu Ihrem Browser verarbeitet werden. Name, E-Mail-Adresse und Nachricht sind Pflichtangaben; ohne sie können wir Ihre Anfrage nicht beantworten.

**Zweck und Rechtsgrundlage:** Wir verwenden die Daten, um Ihre Anfrage zu beantworten und das Formular vor Missbrauch zu schützen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO, wenn Ihre Anfrage einen Vertrag oder dessen Vorbereitung betrifft, sonst Art. 6 Abs. 1 lit. f DSGVO. Unser berechtigtes Interesse ist die Beantwortung von Anfragen und der sichere Betrieb des Formulars.

**Empfänger:** Das Formular wird mit der Software n8n auf einem Server von `[Hosting-Anbieter, Land]` verarbeitet. Die Nachricht wird über `[Gmail / Google Workspace, Google Ireland Limited]` zugestellt `[und in Google Sheets gespeichert]`. `[Falls zutreffend: Hinweis auf Auftragsverarbeitungsverträge und auf Übermittlungen in Drittländer mit deren Grundlage.]`

**Speicherdauer:** Wir löschen Ihre Anfrage, sobald sie abschließend bearbeitet ist, spätestens nach `[z. B. 6 Monaten]`, sofern keine gesetzlichen Aufbewahrungspflichten bestehen. Technische Protokolle werden nach `[14 Tagen]` gelöscht.

**Ihre Rechte:** Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Datenübertragbarkeit sowie das Recht auf Beschwerde bei einer Datenschutz-Aufsichtsbehörde. **Der Verarbeitung auf Grundlage von Art. 6 Abs. 1 lit. f DSGVO können Sie aus Gründen, die sich aus Ihrer besonderen Situation ergeben, jederzeit widersprechen.**

**Verantwortlich:** `[Firma, Anschrift, E-Mail]`

## Vor dem Livegang

- [ ] Platzhalter ersetzt und die genannten Speicherfristen wirklich umgesetzt (Postfach, Tabelle, n8n)
- [ ] Verträge zur Auftragsverarbeitung mit Hosting-Anbieter und E-Mail-Anbieter geprüft
- [ ] `datenschutz.html` auf der Website veröffentlicht und der Link in `kontakt.html` getestet
