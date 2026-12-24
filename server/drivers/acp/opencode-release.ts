// OpenCode's own builds, for installing it without Node.js: the version `npm install -g @opencode/cli` gives (latest on
// npm, 2026-12-24), from https://github.com/anomalyco/opencode/releases/tag/v2.6.7.
// Anomaly publishes a SHA256SUMS file for this release; each archive SHA-256 below was taken from that file and
// re-measured on 2026-12-24 by downloading the asset and running `sha256sum` on it — both agree. Each size is the byte
// count the GitHub assets API and the finished download agree on. Each program SHA-256 is `sha256sum` of the executable
// unpacked from that same verified archive (`unzip -p` / `tar -xzO`); the app checks it after unpacking, before reusing
// an installed copy and at every start. Earlier pins keep their place in `previousPrograms` (the 1.x line, 2.2.5, 2.4.1,
// 2.4.5, 2.5.1 and 2.6.6), so copies installed by them stay usable until they update. x64 takes the "baseline" builds, which need no AVX2 (older Intel CPUs,
// Rosetta); a Linux without glibc takes the musl builds. macOS signing was not re-verified for the 2.x line: the Team
// ID is carried over from the 1.x pin and worth a codesign spot-check.
import type { StandaloneRelease } from "../../contracts.ts";

const VERSION = "2.6.7";
const RELEASE = `https://github.com/anomalyco/opencode/releases/download/v${VERSION}`;

export const OPENCODE_STANDALONE: StandaloneRelease = {
  name: "OpenCode",
  engine: "opencode",
  version: VERSION,
  // github.com answers with a redirect to GitHub's release-asset host.
  hosts: ["github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"],
  macTeamId: "5NZ4Q7NXJ4",
  // The app installs its own copy's updates; OpenCode's self-updater would replace that copy behind its back.
  runEnv: { OPENCODE_DISABLE_AUTOUPDATE: "1" },
  // Program hashes of earlier pins whose installed copies stay usable after this pin moves on: the 1.x line, whose npm
  // name (`opencode-ai`) the previous install command used, then 2.2.5, 2.4.1, 2.4.5, 2.5.1 and 2.6.6.
  previousPrograms: {
    "darwin-arm64": ["417af53923f3d529759ab85ce3e8dd09116f742efcd332de591d2da6ebae696b", "abe4d88594bffb12b364375b8a6732d2d1f7a977195ed1a35c5c76f8e89c9e0e", "e465e8ad79c632149699878465225aecec183b8a1fb23727f60731f5c11c9cc9", "946d56e33f6887931a8b4a77169084ac9efe8da5865d3f4f5b71cfb9f38d726d", "4f257ba99f62159f66a449b3142b094789a65b24cdfc6954aecb4d707dd3bd05", "6cf372013e95085a93ebfad70addd126c32fa7c4792d3c933021fb38f158756f"],
    "darwin-x64": ["362c45dcd36a16215dce88c6b5232fe230f542c25960f01ba4e4a35588f42de9", "f2e7af7237a08e970821aec92c6af95caadeab2fe9f54bd4e76e075d8092d47f", "73d62b32a3cff17278e52d71309d7451c584d333a208df7ee8b565925a73afb5", "a4f35e8a7a8b3e12b6b66f5724295be146289b51fb86492e5f06ac21d8c2d1ad", "fc77aa812d3f5acaffce3a707b8ae0fe545b8bcf011fc608019d9b98fa36e882", "e200116ef3756d1eda7bbba0cfd6a68d19ae4b6c878abacbb6637af525d5c846"],
    "linux-x64": ["538fcb1b6408c8d4608822acee19f7ff5b3a3eb3383c0633c4f06170857312a7", "8d060e1d2fbb9bb44cf09ae6ed1f3f6a7cff070b5227e2f90970132b23a92050", "ec93043f18f8a6b4d8e71ec9260e292ba6f91b66b142782135d40f0b58b0c152", "2447043d446e3de367d76f2b9b46983d317c53ec058e020178b13ec096c02181", "68a16c6e3c1ee6d1872bfdc8d5f42aeedfed863cfff3fc4a69e895678d9e025b", "5328c4344c275168580a3c44657079ecfa4edd5d63602cf98acd3aec76463134"],
    "linux-arm64": ["eba0da50d9cc22f2dd062c32e0e7e58d7ece301aa50aabdad1e9dba4ffbf25b4", "dcc7e6f4ac1672e1884dcb8d26ab333e55ffc3f080e01a7a60177aa05f54935f", "6495e0563da9966f8c2a2ff564c8561158c5751b65a1dde421b1dcfd43af3b6b", "13b0607f3bf1f062866a84e657d8654e82c534c3e0c45cb39e5f72858e607a4e", "4b96d3cd2390ee0479eb9214510a3885b144f7d61f25cbfe913afa12bb58efd3", "d5eb9afd279ce040003a899e31dbd872a8cd8c48af4310d259f771623f461712"],
    "linux-x64-musl": ["ad5ae0ab7b5f0c6fec273648eb91c798fd49ffe0e3f222dcec3ab2d680b132d8", "8b071dcb704137eb9be83cd84ebd634e9409f9b9aaf9d8e562e1c69941743ce4", "148e45bcdf378c783f12c78e30912d4303402e772de7097e7f5505a5390c3241", "3f2398e69e64964aef97a04419c7ba08fd0e047988b89b7746aaa0a5af96e1e7", "4e77633e05b47a658ed288f84cdbc3d7ee42e6fd5a4069321d00837802be6f9b", "3a056e93600ae42293008b5d9a30001f9603d92a2169a99274d9fe7e6845e8db"],
    "linux-arm64-musl": ["2a0cfa6fe7d96ebb89da8d880bd884598d5cdca10e6c3a5b2e63f92c569f1452", "2d719ef7b593a3e836dab611bc28da0e9ee71958d5e72ddb41e0f6abe2924e14", "113347f943508c4312ec066de5f1f3c940d8c53a9a67864d340e1d551c9c78c3", "64f8dd3414c85732860b52c7274b76027ae40418a6556058a8670aec395b34d8", "750ab6d1e3b4dd9f1abe2bcd821fd45c972df17330779ec533cb04d9cbbd082f", "1b579f85a76d2259deed4aa606472f380371243a9d06d2fdfbfb9e8042cf1ffc"],
    "win32-x64": ["eba9fc042ac622648a66ac5764c5ad41a73244eabcd7a00527d651b7c443efbd", "17531635c255d2dd70057b8d50564b829349eae8c2946590ce355f003cb251e6", "70c353635912aac83449e24a950895fcdcc042862c468625739b0a6c79307f28", "f6bc225d2e89c160d1cad4c1e74a3c01716f72b7bafba1093581fd651928d347", "24aa113f2b7bee1f96480be8029c0ecdfd3d1752a1473c36df1fdd7d272df3b6", "236f542e77ff225ff8d871ab59243ca40800713a78190f8cb6af61e437429e44"],
    "win32-arm64": ["92c6c5f6f656e60d6809c029a911ecb578204085945dd2f6e2639981ecab8749", "a614cd11e3c98fb57ce2d3a45988f163ec15689269ee4cea64ee7cf6b2d1b1ee", "6fb62368674e22154a20b009801833e438ab12dbaf108d0c65cc00823f7de992", "6a6355b4e1ea674c0314441c63d518d0591a68124fcf9da5d67e9d633db815c6", "1ba6747bb9fbaf84e32c01be917f30dbbca9f237357cd9c16b761faad45313e2", "d35f83fd5341b728e37bf1d95187f2a339886a436f4240d41ee18314e6a6b7a2"],
  },
  assets: {
    "darwin-arm64": { url: `${RELEASE}/opencode-darwin-arm64.zip`, archive: "zip", executable: "opencode", approxBytes: 113_797_936, sha256: "d9e33dc8611784f98bfdf290a43fa3cd08c6c3da81e241bea583fe09c728ce51", executableSha256: "c9590fb67689521185e5f7d640c34ac40a7bde4a4cd5bc11aefb5c73d78e2edc" },
    "darwin-x64": { url: `${RELEASE}/opencode-darwin-x64-baseline.zip`, archive: "zip", executable: "opencode", approxBytes: 114_055_925, sha256: "f903b6fc3554c1531b8425da925681b14f29a489ca35858851731ed85d7754f1", executableSha256: "afa41e89206a33ed23b0de3b89b3cc83578a48e81e728373b0e2ce5a18cb24c1" },
    "linux-x64": { url: `${RELEASE}/opencode-linux-x64-baseline.tar.gz`, archive: "tar.gz", executable: "opencode", approxBytes: 129_773_307, sha256: "528ca8f31e1260ac12e3a1898227637fec5254fd0286f0b56dbe740b8ba87217", executableSha256: "e92f7128630d206bd32ae5a8e9adfed106b1c97082ffdc591e742ae6a396d34f" },
    "linux-arm64": { url: `${RELEASE}/opencode-linux-arm64.tar.gz`, archive: "tar.gz", executable: "opencode", approxBytes: 127_608_651, sha256: "0dfa90d9c80b232d017b6d14432306e47ed491eb9e99efdf2a8c2b4e261ee184", executableSha256: "1eeba81d810fff55f6cfbbacbeb566ee8b39c542b21650137000879294643634" },
    "linux-x64-musl": { url: `${RELEASE}/opencode-linux-x64-baseline-musl.tar.gz`, archive: "tar.gz", executable: "opencode", approxBytes: 129_238_646, sha256: "18c3cc58bf2b81da9722d435e7af45609d194b3a504dc2cbf5806785176451a6", executableSha256: "40f4e5e71c638291bc07726e48a8c38e175759806e4de9d74795a90cba21081e" },
    "linux-arm64-musl": { url: `${RELEASE}/opencode-linux-arm64-musl.tar.gz`, archive: "tar.gz", executable: "opencode", approxBytes: 126_516_829, sha256: "5395ecbc685f6ead39d783c8fbb9cbdd0fbbd09b6435283e1ca7cb15f96074cc", executableSha256: "af09e30b023f3032f955f6d49ab0c570d6642b45d1616898756532fd65c61a2d" },
    "win32-x64": { url: `${RELEASE}/opencode-windows-x64-baseline.zip`, archive: "zip", executable: "opencode.exe", approxBytes: 131_273_531, sha256: "3c983d26dba540fd984ba5c49af219ac5dc59067ee45ed3b293e500b6dbd3ea6", executableSha256: "eea8f02c886ab2ed94a2b7c67b1bcee03fb63f813c3bfb8492794a475be0865f" },
    "win32-arm64": { url: `${RELEASE}/opencode-windows-arm64.zip`, archive: "zip", executable: "opencode.exe", approxBytes: 123_944_932, sha256: "bef0125416678332c391f9ef3f806b4b83961350572017f8639c6ded2660c385", executableSha256: "f19651007c7c1818fd7ca02259928a72a6bbb909e125dac677a8234ff9cd52d4" },
  },
};
