    /**
     * Headings and labels of Medical History and Transaction History in 12 Philippine languages.
     * The rest of the site stays in English, and records are shown as the clinic wrote them.
     * These translations still need checking by native speakers.
     */
    const HistoryLanguage = {
      storageKey: "comdx_history_language",
      // The order of the words in every row below.
      keys: ["medTitle", "medSub", "txTitle", "txSub", "bloodType", "bloodPressure", "bmi", "allergies", "records", "noRecords",
        "physician", "vitals", "diagnosis", "prescription", "docs", "noDocs", "download", "resultForm", "medCert", "otherDoc",
        "reference", "date", "item", "method", "amount", "benefit", "status", "noTx", "language"],
      names: {
        en: "English", tl: "Tagalog", ceb: "Cebuano", ilo: "Ilocano", hil: "Hiligaynon", war: "Waray", bcl: "Bikol",
        pam: "Kapampangan", pag: "Pangasinan", tsg: "Tausug", mdh: "Maguindanaon", mrw: "Maranao", cbk: "Chavacano"
      },
      words: {
        en: ["Patient Medical History & Clinical Records", "Complete log of your visits, vital signs, physician diagnoses, and laboratory findings.", "Transaction History & Invoice Receipts", "Track all your subscription payments, discounted lab services, and COMDX Pharmacy point redemptions.", "Blood Type", "Latest Blood Pressure", "Body Mass Index", "Known Allergies", "Clinical Records & Diagnostic Reports", "No clinical records logged yet.", "Attending Physician", "Vital Signs", "Diagnosis / Lab Findings", "Prescription / Notes", "Result Forms & Medical Certificates", "No documents yet.", "Download", "Result form", "Medical certificate", "Other document", "Reference ID", "Date", "Package / Service / Redemption", "Payment Method", "Amount", "Clinic Policy / Benefit", "Status", "No transactions recorded yet.", "Language"],
        tl: ["Kasaysayang Medikal at mga Rekord sa Klinika", "Kumpletong tala ng iyong mga pagbisita, vital signs, diagnosis ng doktor, at resulta sa laboratoryo.", "Kasaysayan ng Transaksyon at mga Resibo", "Subaybayan ang lahat ng bayad sa subscription, may diskwentong serbisyo sa lab, at pagpapalit ng puntos sa COMDX Pharmacy.", "Uri ng Dugo", "Pinakabagong Presyon ng Dugo", "Body Mass Index", "Mga Kilalang Allergy", "Mga Rekord sa Klinika at Ulat ng Pagsusuri", "Wala pang naitalang rekord.", "Tumitinging Doktor", "Vital Signs", "Diagnosis / Resulta ng Lab", "Reseta / Mga Tala", "Mga Resulta at Sertipikong Medikal", "Wala pang dokumento.", "I-download", "Pormularyo ng resulta", "Sertipikong medikal", "Iba pang dokumento", "Reference ID", "Petsa", "Package / Serbisyo / Pagpapalit", "Paraan ng Pagbayad", "Halaga", "Patakaran / Benepisyo", "Katayuan", "Wala pang naitalang transaksyon.", "Wika"],
        ceb: ["Kasaysayang Medikal ug mga Rekord sa Klinika", "Kompletong talaan sa imong mga pagbisita, vital signs, diagnosis sa doktor, ug resulta sa laboratoryo.", "Kasaysayan sa Transaksyon ug mga Resibo", "Subaya ang tanan nimong bayad sa subscription, gidiskwentohang serbisyo sa lab, ug paggamit sa puntos sa COMDX Pharmacy.", "Tipo sa Dugo", "Pinakabag-ong Presyon sa Dugo", "Body Mass Index", "Nahibaloang mga Alerhiya", "Mga Rekord sa Klinika ug Taho sa Eksaminasyon", "Wala pay natala nga rekord.", "Nag-atiman nga Doktor", "Vital Signs", "Diagnosis / Resulta sa Lab", "Reseta / Mga Nota", "Mga Resulta ug Sertipikong Medikal", "Wala pay dokumento.", "I-download", "Porma sa resulta", "Sertipikong medikal", "Ubang dokumento", "Reference ID", "Petsa", "Package / Serbisyo / Pag-ilis", "Paagi sa Pagbayad", "Kantidad", "Palisiya / Benepisyo", "Kahimtang", "Wala pay natala nga transaksyon.", "Pinulongan"],
        ilo: ["Pakasaritaan a Medikal ken Rekord iti Klinika", "Kompleto a listaan dagiti panagbisitam, vital signs, diagnosis ti doktor, ken resulta iti laboratorio.", "Pakasaritaan ti Transaksion ken Dagiti Resibo", "Suroten amin a bayadmo iti subscription, naidiskuento a serbisio ti lab, ken panangusar iti puntos iti COMDX Pharmacy.", "Kita ti Dara", "Kaudian a Presion ti Dara", "Body Mass Index", "Ammo nga Allergy", "Rekord iti Klinika ken Report ti Eksamen", "Awan pay ti nailista a rekord.", "Doktor a Mangasikaso", "Vital Signs", "Diagnosis / Resulta ti Lab", "Reseta / Dagiti Nota", "Dagiti Resulta ken Sertipiko a Medikal", "Awan pay dokumento.", "I-download", "Porma ti resulta", "Sertipiko a medikal", "Sabali a dokumento", "Reference ID", "Petsa", "Package / Serbisio / Panagsukat", "Wagas ti Panagbayad", "Gatad", "Annuroten / Benepisio", "Kasasaad", "Awan pay ti nailista a transaksion.", "Pagsasao"],
        hil: ["Kasaysayan Medikal kag mga Rekord sa Klinika", "Kompleto nga lista sang imo mga pagbisita, vital signs, diagnosis sang doktor, kag resulta sa laboratoryo.", "Kasaysayan sang Transaksyon kag mga Resibo", "Bantayi ang tanan mo nga bayad sa subscription, may diskwento nga serbisyo sa lab, kag paggamit sang puntos sa COMDX Pharmacy.", "Tipo sang Dugo", "Pinakabag-o nga Presyon sang Dugo", "Body Mass Index", "Nahibaluan nga mga Allergy", "Mga Rekord sa Klinika kag Report sang Pag-usisa", "Wala pa sang natala nga rekord.", "Nagaatipan nga Doktor", "Vital Signs", "Diagnosis / Resulta sang Lab", "Reseta / Mga Nota", "Mga Resulta kag Sertipiko Medikal", "Wala pa sang dokumento.", "I-download", "Porma sang resulta", "Sertipiko medikal", "Iban nga dokumento", "Reference ID", "Petsa", "Package / Serbisyo / Pag-ilis", "Paagi sang Pagbayad", "Kantidad", "Palisiya / Benepisyo", "Kahimtangan", "Wala pa sang natala nga transaksyon.", "Lenguahe"],
        war: ["Kaagi Medikal ngan mga Rekord ha Klinika", "Kompleto nga talaan han imo mga pagbisita, vital signs, diagnosis han doktor, ngan resulta ha laboratoryo.", "Kaagi han Transaksyon ngan mga Resibo", "Subaya an ngatanan nga bayad mo ha subscription, may diskwento nga serbisyo ha lab, ngan paggamit hin puntos ha COMDX Pharmacy.", "Klase han Dugo", "Pinakabag-o nga Presyon han Dugo", "Body Mass Index", "Nasasabtan nga mga Allergy", "Mga Rekord ha Klinika ngan Report han Eksamin", "Waray pa nakalista nga rekord.", "Nag-aataman nga Doktor", "Vital Signs", "Diagnosis / Resulta han Lab", "Reseta / Mga Nota", "Mga Resulta ngan Sertipiko Medikal", "Waray pa dokumento.", "I-download", "Porma han resulta", "Sertipiko medikal", "Iba nga dokumento", "Reference ID", "Petsa", "Package / Serbisyo / Pagsaliwan", "Paagi han Pagbayad", "Kantidad", "Palisiya / Benepisyo", "Kahimtang", "Waray pa nakalista nga transaksyon.", "Yinaknan"],
        bcl: ["Kasaysayan na Medikal asin mga Rekord sa Klinika", "Kumpletong talaan kan saimong mga pagbisita, vital signs, diagnosis kan doktor, asin resulta sa laboratoryo.", "Kasaysayan kan Transaksyon asin mga Resibo", "Bantayan an gabos mong bayad sa subscription, may diskwentong serbisyo sa lab, asin paggamit nin puntos sa COMDX Pharmacy.", "Klase nin Dugo", "Pinakabagong Presyon nin Dugo", "Body Mass Index", "Aram na mga Allergy", "Mga Rekord sa Klinika asin Report kan Eksamen", "Mayo pang nakatalang rekord.", "Nag-aasikasong Doktor", "Vital Signs", "Diagnosis / Resulta kan Lab", "Reseta / Mga Nota", "Mga Resulta asin Sertipikong Medikal", "Mayo pang dokumento.", "I-download", "Porma nin resulta", "Sertipikong medikal", "Ibang dokumento", "Reference ID", "Petsa", "Package / Serbisyo / Pagribay", "Paagi nin Pagbayad", "Kantidad", "Palisiya / Benepisyo", "Kamugtakan", "Mayo pang nakatalang transaksyon.", "Tataramon"],
        pam: ["Kasalesayan a Medikal at deng Rekord king Klinika", "Kumpletung listaan da reng kekang pamaglawe, vital signs, diagnosis ning doktor, at resulta king laboratoryo.", "Kasalesayan ning Transaksiun at deng Resibu", "Tutukan la ngan deng bayad mu king subscription, serbisyu king lab a atin diskuentu, at pamaggamit puntus king COMDX Pharmacy.", "Klasi ning Daya", "Pekabayung Presiun ning Daya", "Body Mass Index", "Balung Allergy", "Rekord king Klinika at Report ning Eksamen", "Ala pang makalistang rekord.", "Doktor a Mamintuan", "Vital Signs", "Diagnosis / Resulta ning Lab", "Reseta / Deng Nota", "Deng Resulta at Sertipikong Medikal", "Ala pang dokumentu.", "I-download", "Porma ning resulta", "Sertipikong medikal", "Aliwang dokumentu", "Reference ID", "Petsa", "Package / Serbisyu / Pamagalili", "Paralan ning Pamagbayad", "Alaga", "Palisiya / Benepisyu", "Kabilian", "Ala pang makalistang transaksiun.", "Amanu"],
        pag: ["Awaran Medikal tan saray Rekord ed Klinika", "Kumpleton listaan na saray pinmaway mo, vital signs, diagnosis na doktor, tan resulta ed laboratoryo.", "Awaran na Transaksyon tan saray Resibo", "Nengnengen iray amin ya bayad mo ed subscription, serbisyo ed lab ya walay diskwento, tan pangusar na puntos ed COMDX Pharmacy.", "Klase na Dala", "Sankabaloan a Presyon na Dala", "Body Mass Index", "Amtan Allergy", "Saray Rekord ed Klinika tan Report na Eksamen", "Anggapo ni nailistan rekord.", "Doktor ya Mangaasikaso", "Vital Signs", "Diagnosis / Resulta na Lab", "Reseta / Saray Nota", "Saray Resulta tan Sertipikon Medikal", "Anggapo ni dokumento.", "I-download", "Porma na resulta", "Sertipikon medikal", "Arum a dokumento", "Reference ID", "Petsa", "Package / Serbisyo / Panagsalat", "Paraan na Panagbayar", "Balor", "Palisiya / Benepisyo", "Kipapasen", "Anggapo ni nailistan transaksyon.", "Salita"],
        tsg: ["Tarasul sin Pagubat iban Rekod ha Klinika", "Ganap na listahan sin pagbisita mu, vital signs, diagnosis sin duktur, iban resulta ha laboratorio.", "Tarasul sin Transaksiyun iban Resibo", "Kitaa katan bayad mu ha subscription, serbisyu ha lab awn diskwento, iban paggamit puntos ha COMDX Pharmacy.", "Jinis sin Duguq", "Presyon sin Duguq bahu", "Body Mass Index", "Kaingatan na Allergy", "Rekod ha Klinika iban Report sin Pagparaksa", "Wayruun pa rekod.", "Duktur Nag-iipat", "Vital Signs", "Diagnosis / Resulta sin Lab", "Reseta / Nota", "Resulta iban Sertipiko Medikal", "Wayruun pa dokumento.", "I-download", "Porma sin resulta", "Sertipiko medikal", "Dugaing dokumento", "Reference ID", "Waktu", "Package / Serbisyu / Pagganti", "Dan sin Pagbayad", "Halga", "Palisiya / Benepisyo", "Hal", "Wayruun pa transaksiyun.", "Bahasa"],
        mdh: ["Kasaysayan sa Sakit sa Lawas endu mga Rekord sa Klinika", "Tarotop a listaan nu kinaoma nengka, vital signs, diagnosis nu duktor, endu resulta sa laboratoryo.", "Kasaysayan nu Transaksyon endu mga Resibo", "Ilaya ngin i kinabayad nengka sa subscription, serbisyo sa lab a aden diskwento, endu kinausar sa puntos sa COMDX Pharmacy.", "Klasi nu Lugo", "Bagu a Presyon nu Lugo", "Body Mass Index", "Katawan a Allergy", "Mga Rekord sa Klinika endu Report nu Eksamen", "Da pan a rekord.", "Duktor a Pebpagubay", "Vital Signs", "Diagnosis / Resulta nu Lab", "Reseta / mga Nota", "Mga Resulta endu Sertipiko Medikal", "Da pan a dokumento.", "I-download", "Porma nu resulta", "Sertipiko medikal", "Salakaw a dokumento", "Reference ID", "Gay", "Package / Serbisyo / Kinasambi", "Okit nu Kabayad", "Arga", "Palisiya / Benepisyo", "Kabetad", "Da pan a transaksyon.", "Basa"],
        mrw: ["Totholan ko Sakit ago so manga Rekord sa Klinika", "Tarotop a listaan o kiyapakaoma ka, vital signs, diagnosis o doktor, ago resulta ko laboratoryo.", "Totholan o Transaksyon ago so manga Resibo", "Ilaya langon so kiyabayadan ka ko subscription, serbisyo ko lab a aden a diskwento, ago kiyausar ko puntos ko COMDX Pharmacy.", "Soson o Rogo", "Bago a Presyon o Rogo", "Body Mass Index", "Katawan a Allergy", "Manga Rekord sa Klinika ago Report o Eksamen", "Da pen a rekord.", "Doktor a Pephagipat", "Vital Signs", "Diagnosis / Resulta o Lab", "Reseta / manga Nota", "Manga Resulta ago Sertipiko Medikal", "Da pen a dokumento.", "I-download", "Porma o resulta", "Sertipiko medikal", "Salakao a dokumento", "Reference ID", "Gawii", "Package / Serbisyo / Kiyasambi", "Okit o Kapakabayad", "Arga", "Palisiya / Benepisyo", "Betad", "Da pen a transaksyon.", "Basa"],
        cbk: ["Historia Medical y Record del Clinica", "Completo lista de tu visita, vital signs, diagnosis del doctor, y resulta del laboratorio.", "Historia de Transaccion y Recibo", "Mira todo tu pago na subscription, servicio del lab con descuento, y uso de puntos na COMDX Pharmacy.", "Tipo de Sangre", "Ultimo Presion de Sangre", "Body Mass Index", "Conocido Allergy", "Record del Clinica y Report del Examen", "Nuay pa record.", "Doctor que ta Atende", "Vital Signs", "Diagnosis / Resulta del Lab", "Reseta / Nota", "Resulta y Certificado Medical", "Nuay pa documento.", "Download", "Forma de resulta", "Certificado medical", "Otro documento", "Reference ID", "Fecha", "Package / Servicio / Cambio", "Manera de Pago", "Cantidad", "Politica / Beneficio", "Estado", "Nuay pa transaccion.", "Lenguaje"]
      },
      current: "en",

      init() {
        if (typeof localStorage === "undefined") return;
        try {
          const saved = localStorage.getItem(this.storageKey);
          if (saved && this.words[saved]) this.current = saved;
        } catch (error) {
          console.warn("Could not load the history language:", error);
        }
      },

      t(key) {
        const index = this.keys.indexOf(key);
        return this.words[this.current][index] || this.words.en[index] || key;
      },

      picker() {
        return `
          <div class="space-y-1">
            <label class="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700">${this.t("language")}
              <select onchange="HistoryLanguage.set(this.value)" class="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-normal">
                ${Object.entries(this.names).map(([code, name]) => `<option value="${code}" ${code === this.current ? "selected" : ""}>${name}</option>`).join("")}
              </select>
            </label>
            ${this.current === "en" ? "" : '<p class="text-[11px] text-slate-500">Translated headings, not yet checked by a native speaker. Records are shown as the clinic wrote them.</p>'}
          </div>`;
      },

      set(code) {
        if (!this.words[code]) return;
        this.current = code;
        try {
          localStorage.setItem(this.storageKey, code);
        } catch (error) {
          console.warn("Could not save the history language:", error);
        }
        UIRenderer.renderMedicalHistory();
        UIRenderer.renderTransactionHistory();
        if (window.lucide) lucide.createIcons();
      }
    };
    HistoryLanguage.init();
