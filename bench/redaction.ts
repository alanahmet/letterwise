// Measures the basic check (the rules that run with no model at all) on invented letters.
// Run with: npm run bench
//
// Each letter is built from a template and an invented person, so the script knows exactly which
// details are private and which must survive (the deadline, the sender). It then reports how many
// private details were still readable in the text that would be sent online.
//
// The templates are written like real letters, not to flatter the rules: some address the reader
// without a title, some mention the name in the middle of a sentence, some name an employer.
// @ts-expect-error plain JavaScript shared with the service worker
import { findLeaks } from '../public/guard-core.js'
import { detectByRules, redact } from '../src/lib/rules.ts'

type Kind = 'NAME' | 'ADDRESS' | 'ID' | 'BIRTHDATE' | 'PHONE' | 'EMAIL' | 'ACCOUNT' | 'EMPLOYER'

interface Person {
  first: string
  last: string
  street: string
  city: string
  id: string
  ref: string
  birth: string
  phone: string
  email: string
  iban: string
  employer: string
}

const PEOPLE: Record<string, Person[]> = {
  de: [
    { first: 'Yusuf', last: 'Demirtaş', street: 'Ahornweg 4', city: '50667 Köln', id: '48/215/60931', ref: 'KG-2231-778812', birth: '12.03.1991', phone: '0221 5550187', email: 'y.demirtas@posteo.example', iban: 'DE02 1203 0000 0000 2020 51', employer: 'Rheinwerk Montage GmbH' },
    { first: 'Thi Lan', last: 'Nguyen', street: 'Lindenstraße 88a', city: '10969 Berlin', id: '731K904455', ref: 'AZ-90-441207', birth: '27.11.1984', phone: '+49 30 55501234', email: 'lan.nguyen@mailbox.example', iban: 'DE02 5001 0517 0137 0750 30', employer: 'Café Morgenrot' },
    { first: 'Olena', last: 'Kovalenko', street: 'Am Hang 15', city: '80331 München', id: '905B331276', ref: 'BG-11873-0042', birth: '05.07.1996', phone: '089 55509911', email: 'olena.k@web.example', iban: 'DE02 7001 0080 0030 8768 08', employer: 'Isar Pflege Service' },
    { first: 'Karim', last: 'El-Masri', street: 'Hafenstraße 2', city: '20095 Hamburg', id: '12/883/40127', ref: 'JC-55020-9931', birth: '19.01.1979', phone: '040 555 0166', email: 'karim.elmasri@gmx.example', iban: 'DE02 2005 0550 1015 8713 93', employer: 'Nordkai Logistik' },
  ],
  nl: [
    { first: 'Fatima', last: 'el Idrissi', street: 'Kanaalweg 31', city: '3526 KL Utrecht', id: '123456782', ref: 'BD-2026-448120', birth: '08-02-1990', phone: '030 555 0142', email: 'f.elidrissi@ziggo.example', iban: 'NL91 ABNA 0417 1643 00', employer: 'Schoonmaakbedrijf De Ster' },
    { first: 'Piotr', last: 'Wiśniewski', street: 'Dorpsstraat 7', city: '5611 AB Eindhoven', id: '987654329', ref: 'UWV-77-203345', birth: '21-09-1987', phone: '+31 40 555 0199', email: 'piotr.w@kpnmail.example', iban: 'NL02 RABO 0123 4567 89', employer: 'Brabant Kassenbouw BV' },
    { first: 'Selin', last: 'van den Berg', street: 'Lange Nieuwstraat 112-II', city: '1012 NP Amsterdam', id: '246813579', ref: 'TG-5540-11872', birth: '14-06-1993', phone: '020 555 0110', email: 'selin.vdb@xs4all.example', iban: 'NL20 INGB 0001 2345 67', employer: 'Zorggroep Amstel' },
    { first: 'Samuel', last: 'Tesfay', street: 'Molenpad 9', city: '9711 GV Groningen', id: '135792468', ref: 'IND-30-884416', birth: '30-12-1998', phone: '050 555 0177', email: 'samuel.tesfay@hetnet.example', iban: 'NL18 ABNA 0484 8698 68', employer: 'Bakkerij Noorderzon' },
  ],
  fr: [
    { first: 'Aïcha', last: 'Benali', street: '14 rue des Lilas', city: '69003 Lyon', id: '2 91 03 69 123 456 78', ref: '4471209 K', birth: '03/03/1991', phone: '04 55 50 12 34', email: 'aicha.benali@laposte.example', iban: 'FR76 3000 6000 0112 3456 7890 189', employer: 'Boulangerie du Parc' },
    { first: 'Mamadou', last: 'Diallo', street: '8 avenue Jean Jaurès', city: '93200 Saint-Denis', id: '1 88 07 99 345 678 12', ref: '8812043 T', birth: '17/07/1988', phone: '01 55 50 98 76', email: 'm.diallo@orange.example', iban: 'FR76 1027 8060 3100 0204 0990 164', employer: 'Nettoyage Francilien SARL' },
    { first: 'Ioana', last: 'Popescu', street: '27 bis boulevard Carnot', city: '31000 Toulouse', id: '2 95 11 99 876 543 21', ref: '3320981 B', birth: '22/11/1995', phone: '05 55 50 44 11', email: 'ioana.popescu@free.example', iban: 'FR76 2004 1010 0505 0001 3M02 606', employer: 'Clinique des Minimes' },
    { first: 'Nguyen Van', last: 'Minh', street: '3 impasse du Moulin', city: '44000 Nantes', id: '1 82 01 99 222 333 44', ref: '6619034 D', birth: '09/01/1982', phone: '02 55 50 20 20', email: 'vminh@sfr.example', iban: 'FR76 1751 5900 0008 0123 4567 890', employer: 'Atlantique Transports' },
  ],
  en: [
    { first: 'Blessing', last: 'Adeyemi', street: '42 Canal Street', city: 'Manchester M1 3HZ', id: 'QQ 12 34 56 C', ref: 'UC/2026/0044812', birth: '14 May 1992', phone: '0161 555 0123', email: 'blessing.adeyemi@mail.example', iban: 'GB29 NWBK 6016 1331 9268 19', employer: 'Northgate Care Homes' },
    { first: 'Tomasz', last: 'Kowalczyk', street: 'Flat 3, 17 Mill Lane', city: 'Leeds LS1 4AP', id: 'AB 98 76 54 D', ref: 'HMRC-7781-2290', birth: '2 October 1986', phone: '+44 113 555 0177', email: 't.kowalczyk@inbox.example', iban: 'GB82 WEST 1234 5698 7654 32', employer: 'Aire Valley Packaging Ltd' },
    { first: 'Mei', last: 'Chen', street: '9 Orchard Close', city: 'Bristol BS1 5TR', id: 'ZX 44 55 66 A', ref: 'CT-300418-77', birth: '30 January 1999', phone: '0117 555 0190', email: 'mei.chen@post.example', iban: 'GB33 BUKB 2020 1555 5555 55', employer: 'Harbourside Kitchen' },
    { first: 'Ahmad', last: 'Rahimi', street: '128 Station Road', city: 'Birmingham B2 4QA', id: 'JK 21 43 65 B', ref: 'DWP/55/883012', birth: '7 August 1980', phone: '0121 555 0144', email: 'ahmad.rahimi@webmail.example', iban: 'GB94 BARC 1020 1530 0934 59', employer: 'Midland Couriers' },
  ],
  es: [
    { first: 'Valentina', last: 'Rojas Paredes', street: 'Calle Mayor 23, 2º B', city: '28013 Madrid', id: 'X1234567L', ref: 'SS-28-10445578', birth: '11/04/1994', phone: '915 550 123', email: 'valentina.rojas@correo.example', iban: 'ES91 2100 0418 4502 0005 1332', employer: 'Limpiezas Castilla SL' },
    { first: 'Mohamed', last: 'Ouazzani', street: 'Avenida del Puerto 5', city: '46021 Valencia', id: 'Y7654321Z', ref: 'AEAT-2026-771203', birth: '25/08/1985', phone: '+34 963 550 177', email: 'm.ouazzani@buzon.example', iban: 'ES79 2038 5778 9830 0076 0236', employer: 'Cítricos Levante' },
    { first: 'Andrei', last: 'Munteanu', street: 'Plaza de la Paz 1', city: '50001 Zaragoza', id: 'X9988776K', ref: 'EXT-50-0098123', birth: '02/12/1990', phone: '976 550 190', email: 'andrei.m@mensajes.example', iban: 'ES68 0049 1500 0512 3456 7892', employer: 'Construcciones Ebro' },
    { first: 'Liu', last: 'Wei', street: 'Carrer de Mallorca 310', city: '08037 Barcelona', id: 'Z5544332Q', ref: 'TGSS-08-4412790', birth: '18/06/1997', phone: '935 550 111', email: 'liu.wei@correu.example', iban: 'ES21 1465 0100 7220 3087 6293', employer: 'Bar El Racó' },
  ],
  it: [
    { first: 'Daniela', last: 'Moldovan', street: 'Via Roma 45', city: '20121 Milano', id: 'MLDDNL90A41Z129X', ref: 'INPS-2026-0044817', birth: '01/01/1990', phone: '02 5550 1234', email: 'daniela.moldovan@posta.example', iban: 'IT60 X054 2811 1010 0000 0123 456', employer: 'Cooperativa Sole' },
    { first: 'Ibrahim', last: 'Traoré', street: 'Corso Garibaldi 12', city: '10122 Torino', id: 'TRRBHM88L20Z329K', ref: 'AE-771-203345', birth: '20/07/1988', phone: '+39 011 5550 177', email: 'i.traore@email.example', iban: 'IT02 L123 4512 3451 2345 6789 012', employer: 'Officine Piemonte Srl' },
    { first: 'Priya', last: 'De Silva', street: 'Piazza Dante 3', city: '80135 Napoli', id: 'DSLPRY95T55Z209R', ref: 'COM-80-118722', birth: '15/12/1995', phone: '081 5550 190', email: 'priya.desilva@libero.example', iban: 'IT43 K031 0412 7010 0000 0820 420', employer: 'Hotel Belvedere' },
    { first: 'Oleksandr', last: 'Shevchenko', street: 'Viale Europa 78', city: '40127 Bologna', id: 'SHVLSN82B10Z138T', ref: 'QUE-40-0033915', birth: '10/02/1982', phone: '051 5550 144', email: 'o.shevchenko@mail.example', iban: 'IT28 W800 0000 2921 0064 5211 151', employer: 'Trasporti Emilia' },
  ],
}

/** A template returns the letter and what in it is private. `keep` lists what must stay readable. */
type Template = (p: Person) => { text: string; keep: string[] }

const TEMPLATES: Record<string, Template[]> = {
  de: [
    (p) => ({
      keep: ['Jobcenter Köln-Mitte', '20.01.2027'],
      text: `Jobcenter Köln-Mitte\nLuxemburger Straße 121\n50939 Köln\n\nHerrn/Frau\n${p.first} ${p.last}\n${p.street}\n${p.city}\n\nAktenzeichen: ${p.ref}\nKundennummer: ${p.id}\n\nSehr geehrte Frau ${p.last},\n\nbitte reichen Sie bis spätestens 20.01.2027 Ihre Lohnabrechnungen der Firma ${p.employer} ein. Die Leistung wird auf Ihr Konto ${p.iban} überwiesen.\n\nGeburtsdatum laut Akte: ${p.birth}\nRückfragen unter ${p.phone}.\n\nMit freundlichen Grüßen\nIhr Jobcenter`,
    }),
    (p) => ({
      keep: ['Finanzamt Nord', '15.02.2027'],
      text: `Finanzamt Nord\nPostfach 10 20 30\n\n${p.first} ${p.last}\n${p.street}\n${p.city}\n\nSteuernummer: ${p.id}\n\nGuten Tag ${p.first} ${p.last},\n\nfür das Jahr 2025 fehlt uns Ihre Einkommensteuererklärung. Bitte geben Sie diese bis zum 15.02.2027 ab. Sie erreichen uns per E-Mail; wir antworten an ${p.email}.\n\nIhr Finanzamt`,
    }),
    (p) => ({
      keep: ['Ausländerbehörde', '03.03.2027'],
      text: `Stadt Musterhausen, Ausländerbehörde\n\nBetreff: Verlängerung des Aufenthaltstitels von ${p.first} ${p.last}, geboren am ${p.birth}\n\nSehr geehrter Herr ${p.last},\n\nIhr Termin ist am 03.03.2027 um 9:30 Uhr. Bringen Sie den Arbeitsvertrag mit ${p.employer} mit. Ihre Anschrift laut Melderegister: ${p.street}, ${p.city}. Telefon: ${p.phone}. Vorgangsnummer ${p.ref}.`,
    }),
  ],
  nl: [
    (p) => ({
      keep: ['Belastingdienst', '14-01-2027'],
      text: `Belastingdienst\nPostbus 100\n6400 AC Heerlen\n\nDe heer/mevrouw\n${p.first} ${p.last}\n${p.street}\n${p.city}\n\nBurgerservicenummer: ${p.id}\nKenmerk: ${p.ref}\n\nGeachte mevrouw ${p.last},\n\nU moet uiterlijk 14-01-2027 een bedrag van € 318,00 terugbetalen. Wij schrijven dit af van rekening ${p.iban}.\n\nGeboortedatum: ${p.birth}\nVragen? Bel ${p.phone}.`,
    }),
    (p) => ({
      keep: ['UWV', '02-02-2027'],
      text: `UWV\n\n${p.first} ${p.last}\n${p.street}\n${p.city}\n\nBeste ${p.first},\n\nJe werkgever ${p.employer} heeft je ziek gemeld. Stuur ons vóór 02-02-2027 het formulier terug. We mailen de bevestiging naar ${p.email}. Je dossiernummer is ${p.ref}.`,
    }),
    (p) => ({
      keep: ['Gemeente', '19-03-2027'],
      text: `Gemeente Vlietstad, afdeling Burgerzaken\n\nOnderwerp: inschrijving van ${p.first} ${p.last} (geboren op ${p.birth})\n\nGeachte heer ${p.last},\n\nU heeft een afspraak op 19-03-2027. Uw adres volgens onze gegevens: ${p.street}, ${p.city}. BSN ${p.id}. Telefoon ${p.phone}.`,
    }),
  ],
  fr: [
    (p) => ({
      keep: ['Caisse d’Allocations Familiales', '12/01/2027'],
      text: `Caisse d’Allocations Familiales du Rhône\n67 boulevard Vivier Merle\n69003 Lyon\n\nMadame ${p.first} ${p.last}\n${p.street}\n${p.city}\n\nN° allocataire : ${p.ref}\nN° de sécurité sociale : ${p.id}\n\nMadame ${p.last},\n\nVous devez nous envoyer vos justificatifs de revenus avant le 12/01/2027. Le versement est effectué sur le compte ${p.iban}.\n\nNée le ${p.birth}. Téléphone : ${p.phone}.`,
    }),
    (p) => ({
      keep: ['Préfecture', '8 février 2027'],
      text: `Préfecture de la Haute-Garonne\n\n${p.first} ${p.last}\n${p.street}\n${p.city}\n\nBonjour ${p.first} ${p.last},\n\nVotre rendez-vous pour le renouvellement du titre de séjour est fixé au 8 février 2027. Merci d’apporter votre contrat de travail avec ${p.employer}. Une confirmation est envoyée à ${p.email}. Dossier ${p.ref}.`,
    }),
    (p) => ({
      keep: ['Impôts', '25/03/2027'],
      text: `Direction générale des Finances publiques, Service des Impôts des particuliers\n\nObjet : avis de mise en demeure adressé à Monsieur ${p.first} ${p.last}, date de naissance ${p.birth}\n\nMonsieur ${p.last},\n\nVous devez régler la somme de 412,50 € avant le 25/03/2027. Adresse connue : ${p.street}, ${p.city}. Téléphone : ${p.phone}.`,
    }),
  ],
  en: [
    (p) => ({
      keep: ['Department for Work and Pensions', '12 January 2027'],
      text: `Department for Work and Pensions\nUniversal Credit\n\nMs ${p.first} ${p.last}\n${p.street}\n${p.city}\n\nOur reference: ${p.ref}\nNational Insurance number: ${p.id}\n\nDear Ms ${p.last},\n\nYou must send us your payslips from ${p.employer} by 12 January 2027. Payments go to account ${p.iban}.\n\nDate of birth: ${p.birth}\nCall us on ${p.phone}.`,
    }),
    (p) => ({
      keep: ['City Council', '1 February 2027'],
      text: `City Council, Council Tax Team\n\n${p.first} ${p.last}\n${p.street}\n${p.city}\n\nDear ${p.first} ${p.last},\n\nYour council tax account ${p.ref} is in arrears. Pay £184.20 by 1 February 2027 or contact us. We will email ${p.email} with a payment plan.`,
    }),
    (p) => ({
      keep: ['Home Office', '9 March 2027'],
      text: `Home Office, UK Visas and Immigration\n\nSubject: biometric appointment for ${p.first} ${p.last}, born ${p.birth}\n\nDear Mr ${p.last},\n\nYour appointment is on 9 March 2027. Bring your contract with ${p.employer}. Address on file: ${p.street}, ${p.city}. Phone: ${p.phone}. Case ${p.ref}.`,
    }),
  ],
  es: [
    (p) => ({
      keep: ['Agencia Tributaria', '14/01/2027'],
      text: `Agencia Tributaria\nDelegación de Madrid\n\nSra. ${p.first} ${p.last}\n${p.street}\n${p.city}\n\nNIE: ${p.id}\nReferencia: ${p.ref}\n\nEstimada Sra. ${p.last}:\n\nDebe presentar la documentación antes del 14/01/2027. La devolución se ingresará en la cuenta ${p.iban}.\n\nFecha de nacimiento: ${p.birth}. Teléfono: ${p.phone}.`,
    }),
    (p) => ({
      keep: ['Seguridad Social', '3 de febrero de 2027'],
      text: `Tesorería General de la Seguridad Social\n\n${p.first} ${p.last}\n${p.street}\n${p.city}\n\nHola ${p.first}:\n\nSu empresa ${p.employer} ha comunicado su baja. Responda antes del 3 de febrero de 2027. Le escribiremos a ${p.email}. Expediente ${p.ref}.`,
    }),
    (p) => ({
      keep: ['Extranjería', '22/03/2027'],
      text: `Oficina de Extranjería\n\nAsunto: renovación de la autorización de residencia de ${p.first} ${p.last}, fecha de nacimiento ${p.birth}\n\nEstimado Sr. ${p.last}:\n\nTiene cita el 22/03/2027. Domicilio que consta: ${p.street}, ${p.city}. Teléfono ${p.phone}. NIE ${p.id}.`,
    }),
  ],
  it: [
    (p) => ({
      keep: ['INPS', '14/01/2027'],
      text: `INPS, Sede di Milano\nVia Melchiorre Gioia 22\n20124 Milano\n\nGentile Sig.ra ${p.first} ${p.last}\n${p.street}\n${p.city}\n\nCodice fiscale: ${p.id}\nPratica: ${p.ref}\n\nGentile Signora ${p.last},\n\nLa invitiamo a presentare i documenti entro il 14/01/2027. L’importo sarà accreditato sul conto ${p.iban}.\n\nData di nascita: ${p.birth}. Telefono: ${p.phone}.`,
    }),
    (p) => ({
      keep: ['Agenzia delle Entrate', '5 febbraio 2027'],
      text: `Agenzia delle Entrate\n\n${p.first} ${p.last}\n${p.street}\n${p.city}\n\nBuongiorno ${p.first} ${p.last},\n\nil suo datore di lavoro ${p.employer} ha trasmesso la certificazione. Risponda entro il 5 febbraio 2027. Le scriveremo a ${p.email}. Protocollo ${p.ref}.`,
    }),
    (p) => ({
      keep: ['Questura', '18/03/2027'],
      text: `Questura, Ufficio Immigrazione\n\nOggetto: rinnovo del permesso di soggiorno di ${p.first} ${p.last}, data di nascita ${p.birth}\n\nEgregio Sig. ${p.last},\n\nil suo appuntamento è il 18/03/2027. Indirizzo: ${p.street}, ${p.city}. Telefono ${p.phone}. Codice fiscale ${p.id}.`,
    }),
  ],
}

// ---- Held-out set: written after the rules were last changed, and never used to adjust them. ----
const HELD_OUT_PEOPLE: Record<string, Person[]> = {
  de: [
    { first: 'Zainab', last: 'Al-Hakim', street: 'Schillerplatz 3b', city: '70173 Stuttgart', id: '77/402/19355', ref: 'WG-70-5512098', birth: '08.08.1993', phone: '0711 5550 321', email: 'zainab.alhakim@t-online.example', iban: 'DE02 6005 0101 0002 0345 67', employer: 'Schwabenbräu Gastro' },
    { first: 'Dragan', last: 'Petrović', street: 'Zum Alten Wehr 21', city: '28195 Bremen', id: '440P118209', ref: 'RV-28-0077163', birth: '23.04.1975', phone: '+49 421 5550 876', email: 'dragan.petrovic@freenet.example', iban: 'DE02 2905 0101 0001 0876 54', employer: 'Weserstahl AG' },
  ],
  nl: [
    { first: 'Anh', last: 'Tran', street: 'Vechtstraat 58', city: '8011 CX Zwolle', id: '314159265', ref: 'SVB-80-771245', birth: '11-11-1989', phone: '038 555 0133', email: 'anh.tran@planet.example', iban: 'NL44 RABO 0123 4567 01', employer: 'IJssel Catering' },
    { first: 'Rachid', last: 'Bouzid', street: 'Parkweg 240', city: '3011 XB Rotterdam', id: '271828182', ref: 'DUO-30-118860', birth: '04-05-2001', phone: '+31 10 555 0155', email: 'r.bouzid@live.example', iban: 'NL69 INGB 0123 4567 89', employer: 'Maashaven Overslag' },
  ],
  fr: [
    { first: 'Svitlana', last: 'Bondarenko', street: '52 rue Victor Hugo', city: '13001 Marseille', id: '2 93 08 99 555 444 33', ref: '5540982 M', birth: '19/08/1993', phone: '04 55 50 77 88', email: 's.bondarenko@wanadoo.example', iban: 'FR76 1820 6002 1054 8726 6700 217', employer: 'Hôtel du Vieux-Port' },
    { first: 'Abdoulaye', last: 'Sow', street: '6 allée des Tilleuls', city: '59000 Lille', id: '1 90 12 99 111 222 33', ref: '7703418 R', birth: '31/12/1990', phone: '03 55 50 66 55', email: 'abdoulaye.sow@gmail.example', iban: 'FR76 3000 3035 4000 0500 2345 615', employer: 'Nord Bâtiment' },
  ],
  en: [
    { first: 'Gabriela', last: 'Ionescu', street: '71 Queen’s Road', city: 'Nottingham NG1 6FB', id: 'PL 33 22 11 A', ref: 'TC-2026-448810', birth: '21 June 1994', phone: '0115 555 0166', email: 'gabriela.ionescu@mail.example', iban: 'GB12 LOYD 3096 3412 3456 78', employer: 'Trent Valley Foods' },
    { first: 'Hassan', last: 'Abdi', street: '5 Meadow Court', city: 'Cardiff CF10 1EP', id: 'NM 65 43 21 B', ref: 'PIP/88/0041207', birth: '3 March 1983', phone: '029 5550 144', email: 'hassan.abdi@post.example', iban: 'GB60 HBUK 4012 7612 3456 78', employer: 'Bay Taxis' },
  ],
  es: [
    { first: 'Oksana', last: 'Melnyk', street: 'Calle del Sol 14, 3º A', city: '29001 Málaga', id: 'Y1122334T', ref: 'SEPE-29-0098812', birth: '09/09/1992', phone: '952 550 166', email: 'oksana.melnyk@correo.example', iban: 'ES60 0182 2370 4202 0166 5132', employer: 'Hostal La Brisa' },
    { first: 'Youssef', last: 'Bennani', street: 'Rúa Nova 8', city: '15003 A Coruña', id: 'X4455667P', ref: 'DGT-15-332017', birth: '27/02/1987', phone: '+34 981 550 199', email: 'y.bennani@buzon.example', iban: 'ES12 2080 0000 7030 4001 2345', employer: 'Pesquerías Atlántico' },
  ],
  it: [
    { first: 'Amina', last: 'Hussein', street: 'Via Garibaldi 101', city: '16124 Genova', id: 'HSSMNA91C50Z226Y', ref: 'ASL-16-0055291', birth: '10/03/1991', phone: '010 5550 133', email: 'amina.hussein@virgilio.example', iban: 'IT18 H030 6909 6061 0000 0123 456', employer: 'Pulizie Liguri' },
    { first: 'Florin', last: 'Stan', street: 'Largo Augusto 6', city: '37121 Verona', id: 'STNFRN85D12Z129V', ref: 'INAIL-37-771024', birth: '12/04/1985', phone: '+39 045 5550 188', email: 'florin.stan@tiscali.example', iban: 'IT71 C020 0811 7700 0010 1234 567', employer: 'Cantine Adige' },
  ],
}

const HELD_OUT_TEMPLATES: Record<string, Template[]> = {
  de: [
    (p) => ({
      keep: ['Deutsche Rentenversicherung', '28.02.2027'],
      text: `Deutsche Rentenversicherung\n\nAn\n${p.last}, ${p.first}\n${p.street}\n${p.city}\n\nVersicherungsnummer ${p.id}, Zeichen ${p.ref}\n\nSehr geehrte Damen und Herren,\n\nfür ${p.first} ${p.last} (geb. ${p.birth}) fehlen Beitragszeiten. Bitte senden Sie die Nachweise bis 28.02.2027. Der Arbeitgeber ${p.employer} wurde angeschrieben. Rückruf: ${p.phone}, E-Mail: ${p.email}.`,
    }),
    (p) => ({
      keep: ['Wohngeldstelle', '10. März 2027'],
      text: `Stadtverwaltung, Wohngeldstelle\n\nHallo ${p.first},\n\ndein Antrag (${p.ref}) ist eingegangen. Wir brauchen bis zum 10. März 2027 den Mietvertrag für die Wohnung ${p.street} in ${p.city} und einen Kontoauszug zu ${p.iban}.\n\nViele Grüße\nWohngeldstelle`,
    }),
  ],
  nl: [
    (p) => ({
      keep: ['Sociale Verzekeringsbank', '15 februari 2027'],
      text: `Sociale Verzekeringsbank\n\nT.a.v. ${p.first} ${p.last}\n${p.street}\n${p.city}\n\nBetreft: kinderbijslag, registratienummer ${p.ref}\n\nGeachte heer/mevrouw,\n\nStuur ons vóór 15 februari 2027 een kopie van uw verblijfsdocument. BSN: ${p.id}. Wij betalen uit op ${p.iban}. Geboortedatum ${p.birth}.`,
    }),
    (p) => ({
      keep: ['DUO', '01-04-2027'],
      text: `DUO, Dienst Uitvoering Onderwijs\n\nHoi ${p.first},\n\nJe inburgeringstermijn loopt af op 01-04-2027. Volgens je werkgever ${p.employer} werk je 32 uur. Klopt je adres nog? ${p.street}, ${p.city}. Bel ${p.phone} of mail vanaf ${p.email}.`,
    }),
  ],
  fr: [
    (p) => ({
      keep: ['Assurance Maladie', '20 janvier 2027'],
      text: `Assurance Maladie, CPAM des Bouches-du-Rhône\n\nM. ou Mme ${p.last} ${p.first}\n${p.street}\n${p.city}\n\nNuméro de sécurité sociale : ${p.id}\n\nMadame, Monsieur,\n\nNous n’avons pas reçu votre attestation de l’employeur ${p.employer}. Merci de la transmettre avant le 20 janvier 2027. RIB enregistré : ${p.iban}. Date de naissance : ${p.birth}.`,
    }),
    (p) => ({
      keep: ['Pôle emploi', '05/03/2027'],
      text: `France Travail (Pôle emploi)\n\nBonjour ${p.first},\n\nVotre actualisation doit être faite avant le 05/03/2027. Identifiant ${p.ref}. Nous vous contacterons au ${p.phone} ou à ${p.email}. Adresse déclarée : ${p.street}, ${p.city}.`,
    }),
  ],
  en: [
    (p) => ({
      keep: ['HM Revenue and Customs', '31 January 2027'],
      text: `HM Revenue and Customs\nTax Credits Office\n\n${p.last}, ${p.first}\n${p.street}\n${p.city}\n\nNI number ${p.id}   Ref ${p.ref}\n\nDear Sir or Madam,\n\nWe need to check the income of ${p.first} ${p.last} (date of birth ${p.birth}) from ${p.employer}. Reply by 31 January 2027. Refunds are paid to ${p.iban}.`,
    }),
    (p) => ({
      keep: ['Housing Team', '14/02/2027'],
      text: `Housing Team\n\nHi ${p.first},\n\nYour tenancy review for ${p.street}, ${p.city} is due. Please send your documents by 14/02/2027. You can reach us on ${p.phone}; we will reply to ${p.email}. Reference ${p.ref}.`,
    }),
  ],
  es: [
    (p) => ({
      keep: ['Servicio Público de Empleo', '20 de enero de 2027'],
      text: `Servicio Público de Empleo Estatal\n\nD./Dña. ${p.first} ${p.last}\n${p.street}\n${p.city}\n\nExpediente ${p.ref}  NIE ${p.id}\n\nMuy Sr./Sra. mío/a:\n\nLe requerimos que aporte el certificado de empresa de ${p.employer} antes del 20 de enero de 2027. Cuenta de abono: ${p.iban}. Nacido el ${p.birth}.`,
    }),
    (p) => ({
      keep: ['Ayuntamiento', '08/03/2027'],
      text: `Ayuntamiento, Padrón Municipal\n\nBuenos días ${p.first}:\n\nDebe renovar su inscripción antes del 08/03/2027. Domicilio: ${p.street}, ${p.city}. Puede llamar al ${p.phone} o escribir desde ${p.email}.`,
    }),
  ],
  it: [
    (p) => ({
      keep: ['Azienda Sanitaria Locale', '25 gennaio 2027'],
      text: `Azienda Sanitaria Locale\n\nAlla c.a. di ${p.first} ${p.last}\n${p.street}\n${p.city}\n\nCodice fiscale ${p.id} - Pratica ${p.ref}\n\nGentile utente,\n\nla invitiamo a rinnovare la tessera sanitaria entro il 25 gennaio 2027. Datore di lavoro dichiarato: ${p.employer}. Nata il ${p.birth}. IBAN per rimborsi: ${p.iban}.`,
    }),
    (p) => ({
      keep: ['Comune', '12/03/2027'],
      text: `Comune, Ufficio Anagrafe\n\nCiao ${p.first},\n\nla verifica della residenza in ${p.street}, ${p.city} è fissata per il 12/03/2027. Per informazioni: ${p.phone}, ${p.email}.`,
    }),
  ],
}

const FIELDS: Array<[Kind, (p: Person) => string[]]> = [
  ['NAME', (p) => [p.last, p.first]],
  ['ADDRESS', (p) => [p.street]],
  ['ID', (p) => [p.id, p.ref]],
  ['BIRTHDATE', (p) => [p.birth]],
  ['PHONE', (p) => [p.phone]],
  ['EMAIL', (p) => [p.email]],
  ['ACCOUNT', (p) => [p.iban]],
  ['EMPLOYER', (p) => [p.employer]],
]

const LANGUAGE: Record<string, string> = { de: 'German', nl: 'Dutch', fr: 'French', en: 'English', es: 'Spanish', it: 'Italian' }
type Table = Record<string, { hidden: number; total: number }>
const count = (table: Table, key: string, ok: boolean) => {
  table[key] ??= { hidden: 0, total: 0 }
  table[key].total++
  if (ok) table[key].hidden++
}
const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : 'n/a')
const row = (name: string, s: { hidden: number; total: number }) => `| ${name} | ${s.hidden} of ${s.total} | ${pct(s.hidden, s.total)} |`

function evaluate(title: string, peopleByLanguage: Record<string, Person[]>, templates: Record<string, Template[]>) {
  const stats: Table = {}
  const perLanguage: Table = {}
  const misses: string[] = []
  let letters = 0
  let kept = 0
  let keepTotal = 0
  let guardAgrees = 0
  for (const [lang, people] of Object.entries(peopleByLanguage)) {
    for (const person of people) {
      for (const [t, template] of templates[lang].entries()) {
        const { text, keep } = template(person)
        const entities = detectByRules(text)
        const out = redact(text, entities)
        letters++
        for (const [kind, values] of FIELDS) {
          for (const value of values(person)) {
            if (!text.includes(value)) continue
            const hidden = !out.includes(value)
            count(stats, kind, hidden)
            // The employer is something only the on-device model or the reader can catch; it is reported separately.
            if (kind !== 'EMPLOYER') count(perLanguage, LANGUAGE[lang], hidden)
            if (!hidden) misses.push(`${lang}/${t + 1} ${kind}: ${value}`)
          }
        }
        for (const value of keep) {
          keepTotal++
          if (out.includes(value)) kept++
          else misses.push(`${lang}/${t + 1} over-hidden: ${value}`)
        }
        // The guard and the page's own check must agree: nothing marked hidden is in the outgoing text,
        // and the raw letter would be stopped.
        const hiddenValues = entities.filter((e) => e.enabled).map((e) => e.text)
        const body = (s: string) => JSON.stringify({ contents: [{ parts: [{ text: s }] }] })
        if (findLeaks(body(out), '', hiddenValues).length === 0 && (hiddenValues.length === 0 || findLeaks(body(text), '', hiddenValues).length > 0)) guardAgrees++
      }
    }
  }
  const core = Object.entries(stats).filter(([k]) => k !== 'EMPLOYER')
  const sum = core.reduce((a, [, s]) => ({ hidden: a.hidden + s.hidden, total: a.total + s.total }), { hidden: 0, total: 0 })
  console.log(
    [
      `## ${title}: ${letters} invented letters in ${Object.keys(peopleByLanguage).length} languages`,
      '',
      '| Kind of detail | Hidden | Share |',
      '|---|---|---|',
      ...core.map(([k, s]) => row(k, s)),
      row('All of the above', sum),
      row('EMPLOYER (not covered by the rules)', stats.EMPLOYER ?? { hidden: 0, total: 0 }),
      '',
      '| Letter language | Hidden | Share |',
      '|---|---|---|',
      ...Object.entries(perLanguage).map(([k, s]) => row(k, s)),
      '',
      `Deadline and sender still readable after hiding: ${kept} of ${keepTotal} (${pct(kept, keepTotal)})`,
      `Guard agrees with the page (hidden version passes, raw letter is stopped): ${guardAgrees} of ${letters}`,
      '',
    ].join('\n'),
  )
  if (process.argv.includes('--misses')) console.log('Missed:\n' + [...new Set(misses.filter((m) => !m.includes('EMPLOYER')))].join('\n') + '\n')
}

console.log('# Basic check (rules only, no on-device model)\n')
evaluate('Development set (the rules were adjusted against these)', PEOPLE, TEMPLATES)
evaluate('Held-out set (never used to adjust the rules)', HELD_OUT_PEOPLE, HELD_OUT_TEMPLATES)
