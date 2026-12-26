# 10 · Çalışma düzeni

İşin nasıl yapıldığı [AGENTS.md](../../AGENTS.md)'de, neyin yapılacağı [PLAN.md](../../PLAN.md)'dedir. Burada yalnız ikisinin
dayandığı düşünce yazar.

- **Duraktan durağa:** yalnız bir sonraki durağa kadar plan yapılır. Uzağı önceden sabitlemek, öğrenilenle değişmesi gereken işleri
  donduruyordu (27 Aralık 2026).
- **Bir iş, bir dal, bir PR.** Küçük PR okunur, büyük PR onaylanıp geçilir.
- **Önce test.** Beklenen davranış yazılmadan "çalışıyor" denemez.
- **CI bekçidir,** onay makamı değil: testler, sözleşme dosyası ve uygulama denetimi her PR'da çalışır. Birleştirme kararı kişinindir.
- **İki kişi kuralı** yalnız kural ve çeviri satırlarını etkinleştirirken geçerlidir (K6), kod için değil.
