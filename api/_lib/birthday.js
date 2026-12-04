// Chúc mừng sinh nhật tự động: mỗi lần chạy (cron), kiểm tra ai có ngày sinh (lấy ngày + tháng từ ngày sinh đã khai) trùng HÔM NAY
// theo giờ Việt Nam, gửi email chúc mừng — mỗi người chỉ gửi đúng 1 lần/năm (đánh dấu birthdayWishedYear).
const quiz = require("./quiz");
const mail = require("./mail");
const { cfg } = require("./config");
const { honorific } = require("./honorific");

const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function todayMD() {
  const v = new Date(Date.now() + 7 * 3600000);
  return String(v.getUTCMonth() + 1).padStart(2, "0") + "-" + String(v.getUTCDate()).padStart(2, "0");
}
function todayYear() {
  return new Date(Date.now() + 7 * 3600000).getUTCFullYear();
}


// 12 mùa hoa Hà Nội: mỗi tháng sinh một loài hoa (hình kiemtra/bd-fl-MM.png), kèm màu nền thư và màu nhấn theo hoa.
const FLOWERS = {
  1: { n: "Hoa đào", m: "sắc xuân phố phường", bg: "#FFEDF3", box: "#FFDDE8", ac: "#D6336C" },
  2: { n: "Hoa ban", m: "dịu dàng, tinh khôi", bg: "#F7EEFB", box: "#E8D6F4", ac: "#8E4FB8" },
  3: { n: "Hoa sưa", m: "trắng muốt như mây", bg: "#F4F4F8", box: "#E6E8F0", ac: "#6B4A33" },
  4: { n: "Hoa loa kèn", m: "thanh khiết, nhẹ nhàng", bg: "#F1F7E4", box: "#E1EEC6", ac: "#5E8A1E" },
  5: { n: "Hoa phượng", m: "rực đỏ mùa hè", bg: "#FFE9E3", box: "#FFD2C7", ac: "#D1361F" },
  6: { n: "Hoa bằng lăng", m: "tím mộng mơ của những ngày hè", bg: "#F3EBFA", box: "#E5D5F4", ac: "#7E3FB0" },
  7: { n: "Hoa sấu", m: "hương thoảng nhẹ đầu ngõ", bg: "#F6F4E4", box: "#ECE8C6", ac: "#7E8A24" },
  8: { n: "Hoa xoan (dâu da xoan)", m: "khẽ nở bên thềm", bg: "#F5EEF8", box: "#E6D8F0", ac: "#8A4FA8" },
  9: { n: "Hoa sữa", m: "hương thu Hà Nội", bg: "#F6F3E6", box: "#ECE5C9", ac: "#8A7424" },
  10: { n: "Hoa cúc họa mi", m: "trắng tinh khôi", bg: "#EEF4FB", box: "#DCE8F6", ac: "#2F6FB8" },
  11: { n: "Hoa thạch thảo", m: "tím dịu dàng cuối thu", bg: "#F3EEFB", box: "#E3D8F5", ac: "#6B4FB8" },
  12: { n: "Hoa cải vàng", m: "vàng óng ngoại thành", bg: "#FFF8D6", box: "#FFEC9A", ac: "#B58500" },
};

// 12 lời chúc sinh nhật theo 12 mùa hoa: [đoạn 1, đoạn 2, đoạn 3, câu chốt trong khung]. {hon} sẽ được thay bằng Anh/Chị.
const WISHES = {
 "1": [
  "Như sắc đào bung nở đầu xuân, mỗi tuổi mới là một khởi đầu tươi sáng cho hành trình trưởng thành của {hon}.",
  "Nhân ngày sinh nhật, chúc {hon} luôn giữ tinh thần ham học hỏi, mở lòng đón điều mới như đón xuân về.",
  "Mong tuổi mới mang đến thật nhiều may mắn, kiến thức mới và những thành công rực rỡ trong công việc, trong cuộc sống.",
  "Đào xuân khoe sắc thắm tươi – Chúc bạn tuổi mới rạng ngời niềm vui."
 ],
 "2": [
  "Hoa ban dịu dàng và tinh khôi nhắc ta rằng những điều đẹp nhất thường đến từ sự chân thành và kiên trì.",
  "Chúc {hon} luôn giữ được sự trong trẻo trong tâm hồn, sự tò mò để học thêm mỗi ngày và nụ cười nhẹ nhàng trước mọi thử thách.",
  "Mong tuổi mới của {hon} bình yên, nhiều niềm vui giản dị và những bước tiến vững vàng trên con đường nghề nghiệp.",
  "Hoa ban trắng giữa đại ngàn – Chúc bạn tuổi mới bình an, vẹn toàn."
 ],
 "3": [
  "Hoa sưa trắng muốt như mây đầu xuân, đẹp bởi sự thuần khiết và tinh tế – cũng như những giá trị {hon} đang gìn giữ.",
  "Nhân ngày đặc biệt này, chúc {hon} luôn sáng suốt, tinh tế trong từng quyết định và không ngừng làm mới bản thân bằng tri thức.",
  "Mong tuổi mới đem đến cho {hon} nhiều cơ hội đáng giá, những người đồng hành tốt và một năm trọn vẹn thành quả.",
  "Hoa sưa trắng lối tháng ba – Tuổi mới rạng rỡ, chan hòa niềm vui."
 ],
 "4": [
  "Loa kèn thanh khiết báo hiệu mùa mới về – cũng là lúc {hon} bước sang một chương mới đầy hy vọng.",
  "Chúc {hon} luôn nhẹ nhàng mà tự tin, giữ được niềm tin vào chính mình và niềm say mê học hỏi không bao giờ vơi.",
  "Mong tuổi mới mang đến nhiều tin vui, những trải nghiệm đáng nhớ và thật nhiều bình yên trong tâm hồn.",
  "Loa kèn thanh khiết dịu êm – Chúc bạn tuổi mới ấm êm, an lành."
 ],
 "5": [
  "Phượng rực đỏ mùa hè là biểu tượng của nhiệt huyết và tuổi trẻ – và {hon} hôm nay lại thêm một năm rực rỡ.",
  "Chúc {hon} luôn giữ ngọn lửa đam mê trong công việc, dám nghĩ dám làm và không ngừng bứt phá giới hạn của mình.",
  "Mong tuổi mới là mùa của những mục tiêu lớn, những thành công vang dội và những kỷ niệm đẹp bên đồng nghiệp.",
  "Phượng hồng thắp lửa đam mê – Chúc bạn tuổi mới tràn trề niềm vui."
 ],
 "6": [
  "Bằng lăng tím nở rộ đầu hè – dịu dàng mà bền bỉ, như những giá trị lặng lẽ mà {hon} luôn vun đắp.",
  "Chúc {hon} luôn giữ tâm hồn mộng mơ, sự tò mò để học thêm điều mới và niềm tin vào chính mình trước mọi thử thách.",
  "Mong tuổi mới đem đến sự bình an, những thành quả xứng đáng với nỗ lực và một hành trình trưởng thành đầy ý nghĩa.",
  "Bằng lăng tím biếc trời chiều – Chúc bạn tuổi mới gặp nhiều điều vui."
 ],
 "7": [
  "Hương hoa sấu thoảng nhẹ đầu ngõ – như những điều tốt đẹp {hon} lặng lẽ gieo cho mọi người xung quanh.",
  "Nhân ngày sinh nhật, chúc {hon} luôn giữ được sự tinh tế, điềm đạm và niềm yêu thích học hỏi để mỗi ngày một sâu sắc hơn.",
  "Mong tuổi mới nhiều kỷ niệm đẹp, những người bạn đồng hành thân thiết và những thành quả ngọt ngào xứng đáng với nỗ lực.",
  "Hương sấu thoảng nhẹ đầu ngõ – Chúc bạn tuổi mới mọi điều rộng mở."
 ],
 "8": [
  "Hoa xoan khẽ nở bên thềm, nhẹ nhàng mà dịu dàng – như cách {hon} lặng lẽ mang đến sự dễ chịu cho mọi người xung quanh.",
  "Chúc {hon} luôn giữ được sự điềm đạm, bình tĩnh và niềm yêu thích học hỏi để mỗi ngày một vững vàng hơn.",
  "Mong tuổi mới mang đến nhiều niềm vui êm đềm, những dự định như ý và thật nhiều bước tiến trong sự nghiệp.",
  "Hoa xoan khẽ nở bên thềm – Chúc bạn tuổi mới êm đềm niềm vui."
 ],
 "9": [
  "Hương hoa sữa nồng nàn báo thu về Hà Nội – một mùa của nhớ, của lắng đọng và của những điều trưởng thành.",
  "Nhân ngày sinh nhật, chúc {hon} thêm điềm tĩnh, sâu sắc và giữ mãi niềm yêu thích học hỏi, tích lũy mỗi ngày.",
  "Mong tuổi mới nhiều kỷ niệm đẹp, những người bạn đồng hành thân thiết và một mùa thu gặt hái thành quả ngọt ngào.",
  "Hoa sữa thơm ngát phố đêm – Chúc bạn tuổi mới êm đềm, an vui."
 ],
 "10": [
  "Cúc họa mi trắng tinh khôi nở rộ những ngày thu nhắc ta giữ lòng trong sáng và biết trân trọng điều giản dị.",
  "Chúc {hon} luôn tràn đầy lạc quan, giữ nụ cười thật tươi và sự tò mò để học hỏi điều mới mỗi ngày.",
  "Mong tuổi mới mang đến thật nhiều niềm vui bình dị, những bước tiến vững chắc và những người bạn đồng hành đáng quý.",
  "Cúc họa mi trắng tinh khôi – Chúc bạn tuổi mới nụ cười luôn tươi."
 ],
 "11": [
  "Thạch thảo tím nở rộ những ngày cuối thu, dịu dàng mà bền bỉ – nhắc ta giữ sự bình yên và kiên trì trên mỗi chặng đường.",
  "Chúc {hon} luôn tràn đầy lạc quan, giữ nụ cười thật tươi và sự tò mò để học hỏi điều mới mỗi ngày.",
  "Mong tuổi mới mang đến thật nhiều niềm vui bình dị, những bước tiến vững chắc và những người bạn đồng hành đáng quý.",
  "Thạch thảo tím nở bên đường – Chúc bạn tuổi mới yêu thương vấn vương."
 ],
 "12": [
  "Vàng óng cải ngoại thành là màu của một mùa gặt hái – cuối năm, mong {hon} nhìn lại thấy một năm đầy quả ngọt.",
  "Chúc {hon} luôn ấm áp, đủ đầy và giữ mãi tinh thần học hỏi để bước vào năm mới với nhiều năng lượng hơn nữa.",
  "Mong tuổi mới mang đến thật nhiều may mắn, sức khỏe và những thành công vàng ươm xứng đáng với công sức đã bỏ ra.",
  "Hoa cải vàng trải triền đê – Chúc bạn tuổi mới tràn trề say mê."
 ]
};
const TXT = {
 "1": [
  "Đào xuân khoe sắc – Lộc biếc đơm chồi",
  "Tháng 1 về trong sắc hồng dịu dàng của hoa đào, mang theo hơi thở mùa xuân, niềm hy vọng và những khởi đầu mới. Nhân dịp sinh nhật, xin gửi đến bạn những lời chúc tốt đẹp nhất!",
  "Chúc bạn bước sang tuổi mới với thật nhiều niềm vui, luôn giữ tinh thần ham học hỏi để khám phá những điều mới mẻ và không ngừng hoàn thiện bản thân. Mong bạn luôn mạnh khỏe, bình an, có đủ năng lượng để theo đuổi đam mê và cân bằng những điều quan trọng trong cuộc sống. Hy vọng mỗi ngày phía trước sẽ mở ra thêm nhiều cơ hội, giúp bạn phát huy thế mạnh, chinh phục mục tiêu và tạo nên những dấu ấn đáng tự hào.",
  "Đào xuân khoe sắc thắm tươi – Chúc bạn tuổi mới rạng ngời niềm vui."
 ],
 "2": [
  "Ban trắng trời xanh – Dịu dàng trong nắng",
  "Tháng 2 mang sắc trắng pha tím dịu dàng của hoa ban, gợi nhắc về vẻ đẹp tinh khôi, sự bền bỉ và những điều tốt đẹp đang chờ phía trước. Nhân dịp sinh nhật, chúc bạn có một tuổi mới thật nhiều niềm vui và những trải nghiệm đáng nhớ!",
  "Mong bạn luôn giữ được sự tò mò, tinh thần cầu tiến để không ngừng tích lũy tri thức và khám phá những khả năng mới của bản thân. Chúc bạn thật nhiều sức khỏe, luôn lạc quan và tìm thấy sự cân bằng giữa công việc với cuộc sống. Dù phía trước có những thử thách hay cơ hội mới, hy vọng bạn luôn tự tin, kiên định với lựa chọn của mình và từng bước đạt được những điều mong muốn.",
  "Hoa ban trắng giữa đại ngàn – Chúc bạn tuổi mới bình an, vẹn toàn."
 ],
 "3": [
  "Sưa trắng tháng ba – Dịu dàng như khúc tình ca",
  "Tháng 3 dịu dàng trong sắc trắng tinh khôi của hoa sưa, mang đến cảm giác tươi mới và nguồn cảm hứng cho những khởi đầu đầy triển vọng. Nhân ngày đặc biệt này, xin chúc bạn một tuổi mới thật nhiều niềm vui và hạnh phúc!",
  "Mong bạn luôn giữ được niềm say mê khám phá, chủ động học hỏi và không ngừng làm giàu vốn tri thức của mình. Chúc bạn có thật nhiều sức khỏe, tinh thần tích cực và những khoảnh khắc ý nghĩa bên gia đình, bạn bè. Hy vọng tuổi mới sẽ mang đến nhiều cơ hội để bạn thử sức, phát huy năng lực, biến những ý tưởng thành hành động và gặt hái những thành quả xứng đáng với nỗ lực của mình.",
  "Hoa sưa trắng lối tháng ba – Tuổi mới rạng rỡ, chan hòa niềm vui."
 ],
 "4": [
  "Loa kèn tháng tư – Dịu dàng nét đẹp thiên thu",
  "Tháng 4 về cùng sắc trắng thanh khiết của hoa loa kèn, gợi nhắc về vẻ đẹp tinh tế, sự điềm tĩnh và những giá trị bền vững. Nhân dịp sinh nhật, xin gửi đến bạn những lời chúc chân thành và tốt đẹp nhất!",
  "Chúc bạn luôn giữ được tinh thần ham học hỏi, không ngừng trau dồi kiến thức và hoàn thiện những năng lực của bản thân. Mong bạn luôn mạnh khỏe, bình an, biết dành thời gian chăm sóc chính mình và tận hưởng những niềm vui giản dị trong cuộc sống. Trên hành trình phía trước, hy vọng bạn luôn vững vàng trước thử thách, kiên định với mục tiêu và tạo dựng được những thành tựu mang dấu ấn riêng.",
  "Loa kèn thanh khiết dịu êm – Chúc bạn tuổi mới ấm êm, an lành."
 ],
 "5": [
  "Phượng hồng khoe sắc – Tuổi trẻ thăng hoa",
  "Tháng 5 rực rỡ sắc đỏ hoa phượng, gợi nhắc về tuổi trẻ, nhiệt huyết và những khát vọng không ngừng vươn xa. Nhân ngày sinh nhật, chúc bạn luôn tràn đầy năng lượng để theo đuổi những điều mình yêu thích!",
  "Mong bạn luôn giữ tinh thần chủ động học hỏi, mạnh dạn khám phá những điều mới và không ngừng mở rộng giới hạn của bản thân. Chúc bạn có thật nhiều sức khỏe, niềm vui và sự cân bằng để tận hưởng trọn vẹn từng ngày. Hy vọng tuổi mới sẽ tiếp thêm động lực để bạn dám nghĩ, dám làm, tự tin nắm bắt cơ hội, vượt qua thử thách và biến những nỗ lực thành những thành quả nổi bật.",
  "Phượng hồng thắp lửa đam mê – Chúc bạn tuổi mới tràn trề niềm vui."
 ],
 "6": [
  "Bằng lăng tím biếc – Ước mơ nối tiếp",
  "Tháng 6 mang sắc tím bằng lăng, gợi nhắc về tuổi trẻ, sự nhiệt huyết và những ước mơ đang vươn xa. Nhân dịp sinh nhật, xin gửi đến bạn những lời chúc tốt đẹp nhất!",
  "Chúc bạn luôn giữ tinh thần cầu tiến, không ngừng mở rộng kiến thức và tự tin khám phá những khả năng mới. Mong bạn có thật nhiều sức khỏe, niềm vui và nguồn năng lượng tích cực để cân bằng công việc với cuộc sống. Hy vọng tuổi mới sẽ mang đến nhiều cơ hội đáng giá, những trải nghiệm thú vị và động lực để bạn tiếp tục phát triển, chinh phục mục tiêu và tiến gần hơn tới những ước mơ của mình.",
  "Bằng lăng tím biếc trời chiều – Chúc bạn tuổi mới gặp nhiều điều vui."
 ],
 "7": [
  "Hoa sấu đầu hè – Hương xưa tìm về",
  "Tháng 7 gợi nhớ những chùm hoa sấu nhỏ xinh, trắng ngà và giản dị, mang vẻ đẹp mộc mạc, thân thương của Hà Nội. Nhân dịp sinh nhật, chúc bạn có một tuổi mới thật nhiều niềm vui và những điều ý nghĩa!",
  "Mong bạn luôn giữ được tinh thần ham học hỏi, kiên trì tích lũy kiến thức và trưởng thành qua từng trải nghiệm. Chúc bạn luôn mạnh khỏe, bình an, có đủ thời gian dành cho bản thân và những người thân yêu. Hy vọng những nỗ lực mỗi ngày sẽ trở thành nền tảng vững chắc giúp bạn vượt qua thử thách, phát huy năng lực và gặt hái những thành quả xứng đáng trên con đường mình lựa chọn.",
  "Hương sấu thoảng nhẹ đầu ngõ – Chúc bạn tuổi mới mọi điều rộng mở."
 ],
 "8": [
  "Dâu da xoan nở – Nắng vàng trước ngõ",
  "Tháng 8 mang đến sắc hoa dâu da xoan dịu dàng, điểm tô những ngày chuyển mùa bằng vẻ đẹp nhẹ nhàng và tươi mới. Nhân ngày sinh nhật, xin chúc bạn đón tuổi mới với thật nhiều cảm hứng và những trải nghiệm đáng nhớ!",
  "Mong bạn luôn cởi mở trước những kiến thức mới, chủ động học hỏi và khám phá thêm những tiềm năng của bản thân. Chúc bạn có thật nhiều sức khỏe, giữ tinh thần vui vẻ và tìm thấy sự cân bằng trong công việc cũng như cuộc sống. Hy vọng mỗi ngày sẽ mang đến những cơ hội mới để bạn đổi mới tư duy, phát huy thế mạnh, tự tin đón nhận thử thách và tạo nên những bước tiến tích cực.",
  "Hoa xoan khẽ nở bên thềm – Chúc bạn tuổi mới êm đềm niềm vui."
 ],
 "9": [
  "Hoa sữa nồng nàn – Thu về dịu dàng",
  "Tháng 9 về cùng hương hoa sữa dịu dàng, báo hiệu những ngày thu sâu lắng và đầy cảm xúc. Nhân dịp sinh nhật, chúc bạn bước sang tuổi mới với thật nhiều niềm vui, hạnh phúc và những dấu ấn đáng tự hào!",
  "Mong bạn luôn giữ tinh thần ham học hỏi, không ngừng tích lũy kinh nghiệm và phát triển bản thân qua từng chặng đường. Chúc bạn luôn mạnh khỏe, an nhiên và giữ được sự cân bằng để tận hưởng những điều tốt đẹp trong cuộc sống. Hy vọng những nỗ lực hôm nay sẽ trở thành hành trang quý giá, giúp bạn ngày càng trưởng thành, vững vàng trước mọi thử thách và xây dựng những thành tựu bền vững trong tương lai.",
  "Hoa sữa thơm ngát phố đêm – Chúc bạn tuổi mới êm đềm, an vui."
 ],
 "11": [
  "Thạch thảo tím ngát – Niềm tin dào dạt",
  "Tháng 11 mang sắc tím dịu dàng của hoa thạch thảo, gợi nhắc về sự kiên trì, niềm tin và những giá trị bền lâu. Nhân dịp sinh nhật, xin chúc bạn có một tuổi mới thật nhiều niềm vui, sức khỏe và những trải nghiệm đáng nhớ!",
  "Mong bạn luôn giữ vững tinh thần cầu tiến, không ngừng tích lũy tri thức và hoàn thiện năng lực của bản thân. Chúc bạn luôn khỏe mạnh, lạc quan và có đủ năng lượng để theo đuổi những điều mình yêu thích. Hy vọng với sự kiên định và nỗ lực mỗi ngày, bạn sẽ tự tin đón nhận những cơ hội mới, vượt qua thử thách và biến những mục tiêu thành thành quả đáng tự hào.",
  "Thạch thảo tím nở bên đường – Chúc bạn tuổi mới yêu thương vấn vương."
 ],
 "12": [
  "Hoa cải vàng tươi – Đón mùa vui mới",
  "Tháng 12 mang theo sắc vàng rực rỡ của hoa cải, gợi nhắc về những mùa gặt hái, sự ấm áp và những hy vọng mới. Nhân dịp sinh nhật, xin gửi đến bạn những lời chúc tốt đẹp nhất!",
  "Chúc bạn luôn ấm áp, đủ đầy và giữ mãi tinh thần ham học hỏi để bước vào chặng đường mới với nhiều năng lượng hơn nữa. Mong tuổi mới mang đến thật nhiều may mắn, sức khỏe và những niềm vui trọn vẹn bên gia đình, bạn bè. Hy vọng những trải nghiệm đã qua sẽ trở thành hành trang quý giá, tiếp thêm động lực để bạn tiếp tục phát triển bản thân, tự tin chinh phục mục tiêu và gặt hái những thành công xứng đáng với công sức đã bỏ ra.",
  "Hoa cải khoe sắc vàng tươi – Chúc [anh/chị] tuổi mới tràn trề say mê."
 ],
 "10": [
  "Cúc họa mi trắng – Nắng thu dịu dàng",
  "Tháng 10 dịu dàng với những cánh cúc họa mi trắng tinh khôi, gợi lên vẻ đẹp giản dị, sự lạc quan và những niềm vui bình dị trong cuộc sống. Nhân ngày đặc biệt này, chúc bạn có một tuổi mới thật nhiều hạnh phúc và những điều bất ngờ thú vị!",
  "Mong bạn luôn giữ được sự tò mò, niềm say mê học hỏi và tinh thần sẵn sàng khám phá những điều mới mẻ. Chúc bạn thật nhiều sức khỏe, luôn lạc quan và có những khoảnh khắc đáng nhớ bên những người thân yêu. Hy vọng tuổi mới sẽ mở ra nhiều cơ hội để bạn phát huy thế mạnh, tự tin thể hiện bản thân, lan tỏa những giá trị tích cực và đạt được những mục tiêu mình mong muốn.",
  "Cúc họa mi trắng tinh khôi – Chúc bạn tuổi mới nụ cười luôn tươi."
 ]
};
function wishOf(m, hon) { const w = WISHES[String(parseInt(m, 10))] || WISHES[String(todayMonth())]; return w.map((t) => t.split("{hon}").join(hon)); }
// Tháng đã có ảnh bó hoa thật dạng ngang (bd-hero-MM.png, đã kèm thẻ "Sinh nhật Tháng N"): hiện ảnh lớn giữa thư, 3 thẻ lời chúc xếp ngang bên dưới.
const HERO = { 1: true, 2: true, 3: true, 4: true, 5: true, 6: true, 7: true, 9: true, 10: true, 11: true, 12: true, 8: true };
const brk = (t) => String(t).split(/(?<=[.!?]) /).map(esc).join("<br>");
function txtOf(m, hon) { const t = TXT[parseInt(m, 10)]; return t ? t.map((x) => x.split("[Tên]").join(hon).split("[anh/chị]").join(hon.toLowerCase()).replace(/bạn(?! bè)/g, hon.toLowerCase())) : null; }
function flowerOf(m) { m = parseInt(m, 10); return FLOWERS[m] || FLOWERS[todayMonth()]; }
function todayMonth() { return new Date(Date.now() + 7 * 3600000).getUTCMonth() + 1; }

// Email chúc mừng sinh nhật theo mẫu thiết kế: đầu thư (logo + tên hệ thống), tiêu đề "Chúc mừng Sinh nhật!", lời chào theo tên (Anh/Chị),
// 3 đoạn lời chúc có biểu tượng, hình minh hoạ, khung lời chúc và nút "Truy cập hệ thống".
// Hình nằm trong kiemtra/bd-*.png + nền kiemtra/email-bg-birthday.jpg, tải từ web (Gmail không hiện ảnh dạng cid trong nền CSS).
// Chữ luôn là chữ thật (đọc được khi tắt ảnh); Outlook bản máy tính không hỗ trợ ảnh nền nên hiện nền xanh nhạt phẳng.
function cardHtml(name, month) {
  const FL = flowerOf(month), MM = String(parseInt(month, 10) || todayMonth()).padStart(2, "0");
  const base = cfg().appUrl + "/kiemtra/", img = (f) => base + f + "?v=41", F = "'Be Vietnam Pro',Arial,sans-serif";
  const full = String(name || "").trim(), given = full.split(/\s+/).pop() || full;
  const hon = honorific(full), who = (hon + " " + given).trim(), WS = wishOf(month, hon);      // "Anh Hoan" / "Chị Thảo" / "Anh/Chị Tài" khi chưa chắc
  bg = img("email-bg-bd-" + MM + ".jpg"), TX = txtOf(MM, hon);
  // một thẻ lời chúc: biểu tượng | vạch | chữ (vài từ đầu in đậm nghiêng), nền trắng trong suốt nhẹ
  const lead = (t, n) => { const w = t.split(" "); return '<b style="font-style:italic;color:#0F3C8C">' + esc(w.slice(0, n).join(" ")) + '</b> ' + esc(w.slice(n).join(" ")); };
  const P = (t, last) => '<div style="font-family:' + F + ';font-size:14.5px;line-height:1.75;color:#1E2B45;padding:0 0 ' + (last ? '0' : '10px') + '">' + t + '</div>';
  const wish = () => '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 4px"><tr><td bgcolor="#FFFFFF" style="background-color:rgba(255,255,255,0.78);border-radius:20px;padding:20px 24px">' +
    (TX ? P(brk(TX[2]), true) : P(lead(WS[0], 3)) + P(lead(WS[1], 2)) + P(lead(WS[2], 2), true)) +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:16px;border-top:1px solid #C9D8EE"><tr><td valign="middle" style="padding-top:14px;text-align:center;font-family:' + F + ';font-size:15.5px;line-height:1.6;font-weight:700;font-style:italic;color:#0B2A66"><span style="color:' + FL.ac + '">' + esc(TX ? TX[3] : WS[3]).split(" – ").join(" –<br>") + '</span></td></tr></table>' +
    '</td></tr></table>';
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:' + FL.bg + '"><tr><td align="center" style="padding:20px 10px">' +
    '<table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:640px;border-radius:20px">' +
    // Đầu thư: logo
    '<tr><td bgcolor="#FFFFFF" style="background-color:#FFFFFF;border-radius:20px 20px 0 0;border-bottom:1px solid #E1EAF6;padding:16px 26px">' +
    '<img src="' + base + 'logo-kh.png?v=5" width="230" alt="Knowledge Hub – Nền tảng kiểm tra đánh giá trực tuyến" style="display:block;border:0;width:230px;max-width:100%;height:auto"></td></tr>' +
    // Thân thư trên ảnh nền theo mùa hoa
    '<tr><td background="' + bg + '" bgcolor="' + FL.bg + '" valign="top" style="background-color:' + FL.bg + ';background-image:url(' + bg + ');background-size:cover;background-position:center top;background-repeat:no-repeat;border-radius:0 0 20px 20px;padding:20px 0 40px">' +
    // Tiêu đề + thẻ tháng
    '<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle"><img src="' + img("bd-title2.png") + '" width="350" alt="Chúc mừng Sinh nhật!" style="display:block;border:0;width:350px;max-width:100%;height:auto"></td>' +
    (HERO[parseInt(MM, 10)] && MM !== "08" ? '' : '<td valign="bottom" style="padding:0 0 6px 4px"><img src="' + img("bd-tag-" + MM + ".png") + '" width="130" alt="Tháng ' + parseInt(MM, 10) + '" style="display:block;border:0;width:130px;height:auto"></td>') + '</tr></table>' +
    '<div style="font-family:' + F + ';font-size:15px;line-height:1.65;font-weight:700;font-style:italic;color:#111C33;padding:14px 32px 24px">Thân gửi <span style="color:' + FL.ac + '">' + esc(who.charAt(0).toLowerCase() + who.slice(1)) + ',</span></div>' +
    (TX ? '<div style="font-family:' + F + ';font-size:15px;line-height:1.65;color:#1E2B45;padding:0 32px 16px">' + brk(TX[1]) + '</div>'
      : '<div style="font-family:' + F + ';font-size:15px;line-height:1.65;color:#1E2B45;padding:0 32px 16px">Tháng ' + parseInt(MM, 10) + ' mang theo <b style="color:' + FL.ac + '">' + esc(FL.n) + '</b> – ' + esc(FL.m) + '.<br>Nhân dịp sinh nhật, xin gửi đến ' + esc(hon) + ' những lời chúc tốt đẹp nhất!</div>') +
    // 3 thẻ lời chúc + bó hoa
    (HERO[parseInt(MM, 10)]
      ? '<div style="text-align:center;padding:0 20px 8px"><img src="' + img("bd-hero-" + MM + ".png") + '" width="560" alt="Sinh nhật Tháng ' + parseInt(MM, 10) + '" style="border:0;width:560px;max-width:100%;height:auto"></div>' +
        '<div style="padding:0 28px">' + wish() + '</div>'
      : '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' +
        '<td valign="top" style="padding:0 0 0 28px">' + wish() + '</td>' +
        '<td width="190" valign="middle" align="center" style="padding:0 10px 0 4px"><img src="' + img("bd-bq-" + MM + ".png") + '" width="200" alt="" style="display:block;border:0;width:200px;max-width:100%;height:auto"></td></tr></table>') +
    '<div style="height:22px;line-height:22px;font-size:1px">&nbsp;</div>' +
    // Nút
    '<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="' + FL.ac + '" style="background-color:' + FL.ac + ';border-radius:999px;box-shadow:0 8px 18px rgba(20,60,140,.25)">' +
    '<a href="' + esc(base) + '" target="_blank" style="display:inline-block;padding:15px 40px;font-family:' + F + ';font-size:17px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:999px">&#8599;&nbsp; Truy cập hệ thống</a></td></tr></table>' +
    '<div style="font-family:' + F + ';font-size:11px;letter-spacing:.3px;color:#9AA7C0;text-align:center;padding-top:18px">Nền tảng kiểm tra và đánh giá năng lực trực tuyến tích hợp AI<br>dành cho đội ngũ Kinh doanh Kênh GT.</div>' +
    '</td></tr></table></td></tr></table>';
}
function cardText(name, month) {
  const full = String(name || "").trim(), given = full.split(/\s+/).pop() || full, hon = honorific(full), FL = flowerOf(month), WS = wishOf(month, hon), TX = txtOf(month, hon);
  if (TX) return "Chúc mừng Sinh nhật!\n\nThân gửi " + hon.toLowerCase() + " " + given + ",\n\n" + TX[1].split(/(?<=[.!?]) /).join("\n") + "\n\n" + TX[2].split(/(?<=[.!?]) /).join("\n") + "\n\n" + TX[3] + "";
  return "Chúc mừng Sinh nhật!\n\nXin chào " + hon + " " + given + ",\n\nTháng " + (parseInt(month, 10) || todayMonth()) + " là mùa hoa Hà Nội của " + FL.n + " – " + FL.m + ".\n\n" + WS[0] + "\n\n" + WS[1] + "\n\n" + WS[2] + "\n\n" + WS[3] + "";
}


// Gửi email chúc mừng cho ai sinh nhật hôm nay và CHƯA được chúc trong năm nay. Gọi từ cron, chạy lại nhiều lần/ngày vẫn an toàn.
async function run() {
  const md = todayMD(), yr = todayYear();
  const candidates = await quiz.getCandidates();
  const todays = candidates.filter((c) => !quiz.isLeft(c) && quiz.birthMD(c.birthDate) === md);
  let sent = 0;
  let touched = false;
  for (const c of todays) {
    if (c.birthdayWishedYear === yr) continue; // đã gửi năm nay rồi, không gửi lại
    if (c.email) {
      try {
        const name = c.name || c.code;
        await mail.send({ fromName: mail.KT_NAME, to: c.email, subject: "🎉 Chúc mừng sinh nhật " + name + "!", html: cardHtml(name, md.slice(0, 2)), text: cardText(name, md.slice(0, 2)) });
        sent++;
      } catch (e) { /* lỗi gửi riêng người này: bỏ qua, thử lại lượt cron sau trong cùng ngày */ continue; }
    }
    c.birthdayWishedYear = yr; touched = true; // đánh dấu đã xử lý (có email hay không) để không lặp lại trong ngày
  }
  if (touched) await quiz.saveCandidates(candidates);
  return { sent, date: md, today: todays.map((c) => ({ code: c.code, name: c.name || c.code })) };
}

// Danh sách sinh nhật hôm nay, dùng cho banner trang quản trị (không gửi email, chỉ xem).
async function today() {
  const md = todayMD();
  const candidates = await quiz.getCandidates();
  return candidates.filter((c) => !quiz.isLeft(c) && quiz.birthMD(c.birthDate) === md).map((c) => ({ code: c.code, name: c.name || c.code, manager: c.manager || "" }));
}

// Popup chúc mừng trên trình duyệt: trả { who } nếu HÔM NAY (giờ VN) đúng ngày + tháng sinh của người này, ngược lại null.
function greetFor(c) {
  try {
    if (!c || !c.code || quiz.birthMD(c.birthDate) !== todayMD()) return null;
    const full = String(c.name || "").trim(), given = full.split(/\s+/).pop() || full, hon = honorific(full);
    return { who: (hon + " " + given).trim(), hon };
  } catch (e) { return null; }
}
async function greetForCode(code) {
  try { const k = quiz.normCode(code); if (!k) return null; return greetFor((await quiz.getCandidates()).find((x) => quiz.normCode(x.code) === k) || (await quiz.findTestByCode(k))); } catch (e) { return null; }
}
// Popup Giáng sinh: luôn kèm tên người nhận (không tên thì không hiện).
function xmasFor(c) {
  try {
    if (!c || !c.code || !String(c.name || "").trim()) return null;
    const full = String(c.name).trim(), given = full.split(/\s+/).pop() || full, hon = honorific(full);
    return { who: (hon + " " + given).trim(), hon };
  } catch (e) { return null; }
}
async function xmasForCode(code) {
  try { const k = quiz.normCode(code); if (!k) return null; return xmasFor((await quiz.getCandidates()).find((x) => quiz.normCode(x.code) === k) || (await quiz.findTestByCode(k))); } catch (e) { return null; }
}
module.exports = { FLOWERS, TXT, xmasFor, xmasForCode, run, today, todayMD, cardHtml, cardText, greetFor, greetForCode };
