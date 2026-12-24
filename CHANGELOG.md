# Changelog

## [0.2.0](https://github.com/FarukValjevac/sharexp/compare/v0.1.0...v0.2.0) (2026-12-24)


### Features

* accept TRUST_PROXY=0 in production only for a local APP_URL ([#129](https://github.com/FarukValjevac/sharexp/issues/129)) ([104daaf](https://github.com/FarukValjevac/sharexp/commit/104daafbe3ec7c40ed52b60883affe40cbe7a73c))
* bound the expense lists and tell similar entries apart ([#119](https://github.com/FarukValjevac/sharexp/issues/119)) ([9893188](https://github.com/FarukValjevac/sharexp/commit/9893188e94499781bf9a17cc3f61eeae81eb3594))
* create an example group with the seed command ([#120](https://github.com/FarukValjevac/sharexp/issues/120)) ([4503048](https://github.com/FarukValjevac/sharexp/commit/4503048553006004e17af51a5c6442854f567907))
* encrypt invite links in the database ([#130](https://github.com/FarukValjevac/sharexp/issues/130)) ([cfb6d48](https://github.com/FarukValjevac/sharexp/commit/cfb6d48ddf583834a81a040d9c8eb5b6f071d1bc))
* enforce the money rules in the database ([#118](https://github.com/FarukValjevac/sharexp/issues/118)) ([8e70d66](https://github.com/FarukValjevac/sharexp/commit/8e70d66a236be486bc611a788f920a6b909b993b))
* let invite links expire after 7 days ([#107](https://github.com/FarukValjevac/sharexp/issues/107)) ([e759a1c](https://github.com/FarukValjevac/sharexp/commit/e759a1c68a908b9b7ca0cafb6347178ed22640cb))
* let removed members delete their account with an open balance ([#126](https://github.com/FarukValjevac/sharexp/issues/126)) ([0a1643b](https://github.com/FarukValjevac/sharexp/commit/0a1643bd74d94e407d86452c1ba377403c82cb36))
* M0 foundation: stack skill, skeleton, i18n, theme, database, CI ([39ed5ba](https://github.com/FarukValjevac/sharexp/commit/39ed5bafce904e446a5c9a48644ad77ba3aeffef))
* M1 accounts and groups: magic-link sign-in, groups, invites, privacy ([#38](https://github.com/FarukValjevac/sharexp/issues/38)) ([23d9701](https://github.com/FarukValjevac/sharexp/commit/23d9701b69837f8d65ab3ed0cd8f687204635e8d))
* M2 expenses and splitting: four split modes, exact cents, balances ([#45](https://github.com/FarukValjevac/sharexp/issues/45)) ([4471d6c](https://github.com/FarukValjevac/sharexp/commit/4471d6c0acedc8e8bc567f08ccbbeea607474fea))
* M3 settling up: payments and the fewest transfers ([#52](https://github.com/FarukValjevac/sharexp/issues/52)) ([bb65ae0](https://github.com/FarukValjevac/sharexp/commit/bb65ae02895884ad21f14ccf021499662dfc3824))
* M4 several currencies with ECB rates and exact conversion ([#58](https://github.com/FarukValjevac/sharexp/issues/58)) ([7f31382](https://github.com/FarukValjevac/sharexp/commit/7f3138235dece144cc946d1183e411d572f5dc13))
* M5 privacy and polish: export, account deletion, feed, search, CSV, accessibility ([#76](https://github.com/FarukValjevac/sharexp/issues/76)) ([06f4474](https://github.com/FarukValjevac/sharexp/commit/06f4474f0a69ec2280808a71aa3cbe3f2d0ebea1))
* M6 visual redesign: design system, app shell and polished screens ([#82](https://github.com/FarukValjevac/sharexp/issues/82)) ([abe3969](https://github.com/FarukValjevac/sharexp/commit/abe39699c81ba257a265f6dca16cabe389f46cd7))
* replace the invite link when a member is removed ([#127](https://github.com/FarukValjevac/sharexp/issues/127)) ([33eead0](https://github.com/FarukValjevac/sharexp/commit/33eead0464a10cef396dae6dbd41e267452c3b6a))
* sign out everywhere ([#125](https://github.com/FarukValjevac/sharexp/issues/125)) ([2bb5a32](https://github.com/FarukValjevac/sharexp/commit/2bb5a32776ced2464121c4c48a6c6a185e456a23))


### Bug Fixes

* correct the English decimal errors for currencies without decimals ([#104](https://github.com/FarukValjevac/sharexp/issues/104)) ([e4c2a34](https://github.com/FarukValjevac/sharexp/commit/e4c2a342da4802d4edc67e71614e058c6dc496e3))
* keep a deleted account from joining or creating a group ([#113](https://github.com/FarukValjevac/sharexp/issues/113)) ([c32b775](https://github.com/FarukValjevac/sharexp/commit/c32b775ba89c66a56f03b988d57d347a88f49f73))
* keep members from leaving with an open balance ([#111](https://github.com/FarukValjevac/sharexp/issues/111)) ([03e1df3](https://github.com/FarukValjevac/sharexp/commit/03e1df315f885b563fd64ff2335a52405bfe6c91))
* stop sign-in limits from locking other people out ([#106](https://github.com/FarukValjevac/sharexp/issues/106)) ([9eafeec](https://github.com/FarukValjevac/sharexp/commit/9eafeec6955784681018c32dfd0414bf1aee3fb2))
