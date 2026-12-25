// ---------- facts corpus + honesty guards ----------
function factsText(S) {
  const parts = [];
  const walk = v => { if (v == null) return; if (typeof v === 'string') parts.push(v); else if (Array.isArray(v)) v.forEach(walk); else if (typeof v === 'object') Object.values(v).forEach(walk); };
  walk(S.cv); walk(S.letterBlocks); walk(S.extraSkills); walk(S.candidate);
  return parts.join('\n');
}
const SYN = [['wlan', 'wi-fi', 'wifi'], ['ki', 'ai', 'künstliche intelligenz', 'artificial intelligence'], ['firewall', 'firewalls'], ['router', 'routers', 'routern'],
  ['switch', 'switches'], ['netzwerk', 'network', 'networks', 'netzwerke', 'netzwerken'], ['it-support', 'it support', 'support'], ['1st-level', '1st level', '2nd-level', '2nd level'],
  ['backup', 'backups', 'datensicherung'], ['automatisierung', 'automation', 'automatisierungen', 'automations'], ['server', 'servers'], ['linux', 'ubuntu'],
  ['rest-api', 'rest api', 'rest-apis', 'rest apis', 'api', 'apis'], ['telekommunikation', 'telecommunications', 'telecom', 'telekommunikationstechnik'],
  ['it-sicherheit', 'it security', 'security', 'cybersecurity', 'network security'], ['glasfaser', 'fibre', 'fiber', 'fibre-optic'], ['cloud', 'cloud-dienste', 'cloud services'],
  ['englisch', 'english'], ['deutsch', 'german'], ['javascript', 'js'], ['python'], ['docker'], ['postgresql', 'postgres'], ['webhook', 'webhooks']];
const wordRe = w => new RegExp('(^|[^a-z0-9äöüß])' + w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '($|[^a-z0-9äöüß])', 'i');
const GENERIC_TAIL = /^(infrastruktur|infrastructure|betrieb|operations?|umgebung|landschaft|komponenten|components|geräte|devices|technik|technology|administration|management|systeme?|systems?|lösungen|solutions)$/;
const STOP = new Set(['und', 'and', 'oder', 'or', 'mit', 'with', 'für', 'for', 'von', 'of', 'der', 'die', 'das', 'the', 'im', 'in', 'kenntnisse', 'erfahrung', 'experience', 'knowledge']);
function inFacts(term, facts) {
  const t = clean(term).toLowerCase(); if (!t) return false;
  const one = w => wordRe(w).test(facts) || !!SYN.find(g => g.includes(w))?.some(s => wordRe(s).test(facts));
  if (one(t)) return true;
  // "1st-Level-Support" → 1st + level + support; "Netzwerkinfrastruktur" → netzwerk + infrastruktur
  const parts = t.split(/[\s\-\/]+/).filter(w => w && !STOP.has(w));
  if (parts.length > 1 && parts.every(w => one(w) || GENERIC_TAIL.test(w))) return parts.some(w => one(w));
  if (parts.length === 1) {
    const w = parts[0];
    for (let i = 5; i <= w.length - 5; i++) if (one(w.slice(0, i)) && GENERIC_TAIL.test(w.slice(i))) return true;
  }
  return false;
}
// Tech words the AI must not add unless they are in the facts. A sentence that only says
// "not used yet / willing to learn" may name them (honest gap sentence).
const TECH_TERMS = ['Kubernetes', 'K8s', 'OpenShift', 'Ansible', 'Terraform', 'Puppet', 'Chef', 'Azure', 'Entra', 'Intune', 'Active Directory', 'Microsoft 365', 'M365', 'Office 365', 'Exchange', 'SharePoint', 'Teams',
  'GCP', 'Google Cloud', 'AWS', 'Cisco', 'CCNA', 'CCNP', 'CCIE', 'Juniper', 'Fortinet', 'FortiGate', 'Palo Alto', 'Sophos', 'Lancom', 'Ubiquiti', 'Aruba', 'Meraki', 'Mikrotik', 'pfSense', 'OPNsense',
  'VMware', 'vSphere', 'ESXi', 'Hyper-V', 'Proxmox', 'Citrix', 'Windows Server', 'PowerShell', 'Bash', 'ITIL', 'ISO 27001', 'BSI', 'SAP', 'Java', 'C#', '.NET', 'Golang', 'Rust', 'PHP', 'React', 'Angular', 'Vue', 'TypeScript',
  'SQL Server', 'MySQL', 'MongoDB', 'Oracle', 'Kafka', 'Jenkins', 'GitLab', 'GitHub Actions', 'CI/CD', 'Prometheus', 'Grafana', 'Zabbix', 'Nagios', 'Splunk', 'SIEM', 'SOC',
  'MPLS', 'BGP', 'OSPF', 'EIGRP', 'SD-WAN', 'SRv6', 'VXLAN', 'LTE', '5G', 'RAN', 'VoIP', 'SIP', 'Wireshark', 'DOCSIS', 'GPON', 'Make.com', 'Zapier', 'Power Automate', 'UiPath', 'LangChain', 'RAG', 'TCP/IP', 'VLAN', 'VPN', 'DNS', 'DHCP', 'IPv6',
  'WLAN', 'Wi-Fi', 'LAN', 'Router', 'Routern', 'Switches', '1st-Level', '2nd-Level',
  'Jira', 'Confluence', 'ServiceNow', 'Salesforce', 'HubSpot', 'Kotlin', 'Swift', 'Scala', 'Hadoop', 'Spark', 'Snowflake', 'Databricks', 'Power BI', 'Tableau'];
// Product names that are also everyday words ("I ran the network", "I work with teams"): only the exact spelling counts.
const EVERYDAY = new Set(['Teams', 'RAN', 'React', 'Exchange', 'Swift', 'Chef', 'Puppet', 'Rust', 'Spark', 'Oracle', 'Bash']);
const names = (t, sent) => EVERYDAY.has(t) ? new RegExp('(^|[^A-Za-z0-9ÄÖÜäöüß])' + t + '($|[^A-Za-z0-9ÄÖÜäöüß])').test(sent) : wordRe(t).test(sent);
const GAP_MARKER = /(noch nicht|bisher nicht|bisher kaum|not yet|have not|haven't|einarbeiten|einzuarbeiten|willing to learn|gern (?:ein|dazu)?lernen|lernbereit|eager to learn|neu für mich|new to me)/i;
// A sentence ends at . ! ? + space + a capital/bullet, never inside "24.04" or after an abbreviation like "B. Eng." or "z. B.".
function splitSentences(text) { return String(text || '').split(/(?<=[.!?]["»“”)]*)(?<!(?:^|[\s(])(?:[A-Za-z]|Eng|Sc|Dr|Prof|bzw|ca|Nr|inkl|ggf|evtl|usw|vgl|z\. ?B|d\. ?h|u\. ?a)\.)\s+(?=[A-ZÄÖÜ„"(•])/).filter(s => s.trim()); }
const numsIn = s => (String(s).match(/\d+(?:[.,]\d+)*/g) || []).map(n => (/^\d{1,3}([.,]\d{3})+$/.test(n) ? n.replace(/[.,]/g, '') : n.replace(',', '.')));
// Job titles the candidate must not give himself unless the facts (or the ad title, when he only names the role) say so.
// "Ingenieur" is a protected title in Germany: a B.Eng. alone does not make it a self-description.
const TITLE_RE = /[a-zäöüß-]*ingenieur(?:in)?|\bengineer\b|\bIT[- ]?Manager(?:in)?\b/gi;
function badTitle(sent, facts, adTitle) {
  for (const m of String(sent).match(TITLE_RE) || []) if (!wordRe(m).test(facts) && !wordRe(m).test(adTitle || '')) return m;
  return '';
}
function guardText(text, facts, extraNumbers = [], adTitle = '') {
  const okNums = new Set([...numsIn(facts), ...extraNumbers.map(String)]);
  const removed = [];
  const kept = splitSentences(text).filter(sent => {
    const badNum = numsIn(sent).find(n => !okNums.has(n));
    const badTerm = TECH_TERMS.find(t => names(t, sent) && !inFacts(t, facts) && !GAP_MARKER.test(sent)) || badTitle(sent, facts, adTitle);
    if (badNum || badTerm) { removed.push({ sentence: clean(sent), why: badNum ? '#' + badNum : badTerm }); return false; }
    return true;
  });
  return { text: clean(kept.join(' ')), removed };
}
