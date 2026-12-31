You score Czech words for a word game. The input file has sections "## <secret>" and then 30 rows "NN: w1 ... w10" (300 candidate words per secret). For every candidate, give an integer 0–100: how close in meaning a typical Czech player finds it to the secret word. Think of the player's first guesses: what does the secret word bring to mind? Judge meaning, not spelling or grammar.

Scale:
- 95–100: the same thing: synonym, or the same thing as a female, young or small one (hrudník – hruď, pes – fena, pes – štěně, pes – psík).
- 85–94: very tight link: a direct part or whole, the main ingredient or material, the typical place, actor or act, a word derived from the secret (pivo – chmel, pivo – pivovar, hrudník – žebro, pes – psí, fotbal – gól).
- 70–84: the nearest neighbours of the same group, which a player guesses at once (pes – kočka, fotbal – hokej, auto – motorka, čokoláda – sušenka, pivo – víno, hrudník – břicho). Also the general class (pes – zvíře, fotbal – sport).
- 60–80: single kinds of the secret (dog breeds, car makes, fish species). Give them at most 80, and give rare or very specific kinds less, so they do not fill the top of the list.
- 40–69: the same field, but further away.
- 15–39: loose link.
- 0–14: no real link, or only a similar look or grammar.
Inflected forms (e.g. "prší", "hrudí") count like their base word.

Also add up to 20 words that are missing from the list but belong very close (score ≥ 80): base form only (noun in nominative singular, verb in infinitive, adjective in masculine singular), lowercase Czech letters only, not already in the list and not the secret itself.

Output format, exactly, for every section in the same order:
## <secret>
01: s1 s2 s3 s4 s5 s6 s7 s8 s9 s10
... (rows 01 to 30, each with exactly 10 integers in the same order as the words of that input row)
+: word:score word:score ...   (the extra words, one line; empty after "+:" if none)

Blank line between sections. Nothing else in the file.
