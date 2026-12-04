(() => {
  const ACTIONS = Object.freeze([
    "doll_rest",
    "doll_wake",
    "dance",
    "dive",
    "run",
    "derp",
    "interact",
    "alarm",
  ]);

  const SKINS = Object.freeze([
    "base",
    "crystal_rose",
    "soul_fighter",
    "cafe_cuties",
  ]);

  const SPEECH_LINES = Object.freeze({
    doll_rest: Object.freeze({
      base: Object.freeze([
        "Gwen nghỉ xíu, cấm chọc nha!",
        "Thu nhỏ lại, Gwen đi ngủ đây~",
        "Gwen làm búp bê chút nhé!",
      ]),
      crystal_rose: Object.freeze([
        "Gwen khép mắt nghỉ một chút~",
        "Đừng làm phiền giấc mơ của Gwen nhé.",
        "Gwen tạm nghỉ giữa vườn hồng.",
      ]),
      soul_fighter: Object.freeze([
        "Gwen sạc pin tí, lát chiến tiếp!",
        "Nghỉ giữa hiệp thôi, Gwen chưa thua đâu!",
        "Gwen tạm cất kéo, gọi là ra ngay!",
      ]),
      cafe_cuties: Object.freeze([
        "Gwen nghỉ tay nhâm nhi chút trà~",
        "Đợi bánh chín, Gwen chợp mắt xíu!",
        "Gwen ngồi ngoan làm búp bê tiệm trà~",
      ]),
    }),
    doll_wake: Object.freeze({
      base: Object.freeze([
        "Xoẹt! Gwen quay lại rồi đây!",
        "Gọi Gwen hả? Cắt gì nào!",
        "Bất ngờ chưa, Gwen tỉnh rồi nè!",
      ]),
      crystal_rose: Object.freeze([
        "Gwen trở lại rồi, đợi lâu chưa?",
        "Hoa hồng nở, Gwen thức giấc đây~",
        "Có việc gì cần tới Gwen sao?",
      ]),
      soul_fighter: Object.freeze([
        "Hiệp mới! Gwen sẵn sàng rồi!",
        "Gwen trở lại! Ai muốn thử sức?",
        "Hết giờ nghỉ, Gwen lên sàn đây!",
      ]),
      cafe_cuties: Object.freeze([
        "Dạ, Gwen có mặt ngay đây~",
        "Gwen tỉnh rồi, trà bánh sẵn sàng!",
        "Ngủ xíu mà Gwen tươi rói luôn!",
      ]),
    }),
    dance: Object.freeze({
      base: Object.freeze([
        "Xem Gwen nhảy này, xịn chưa!",
        "Cất kéo đi, quẩy cùng Gwen nào!",
        "Nhạc lên! Sàn này của Gwen!",
      ]),
      crystal_rose: Object.freeze([
        "Mời cậu ngắm điệu múa của Gwen~",
        "Gwen xoay một vòng thật xinh nhé!",
        "Sân khấu pha lê này là của Gwen!",
      ]),
      soul_fighter: Object.freeze([
        "Điệu nhảy chiến thắng của Gwen nè!",
        "Quẩy lên! Gwen cháy hết mình luôn!",
        "Đấu sĩ Gwen cũng biết nhảy đấy!",
      ]),
      cafe_cuties: Object.freeze([
        "Vũ điệu trà chiều cùng Gwen nào~",
        "Xoay vòng tròn ngọt như kem tươi!",
        "Vui quá đi, nhảy với Gwen nhé!",
      ]),
    }),
    dive: Object.freeze({
      base: Object.freeze([
        "Ú òa! Gwen đổi chỗ rồi nè!",
        "Gwen lặn sương, đố tìm thấy!",
        "Chớp mắt là Gwen sang góc mới!",
      ]),
      crystal_rose: Object.freeze([
        "Gwen lướt nhẹ qua làn cánh hoa~",
        "Gwen đổi góc ngắm cảnh một chút.",
        "Thoắt ẩn thoắt hiện như giấc mơ~",
      ]),
      soul_fighter: Object.freeze([
        "Gwen né chiêu! Tốc biến siêu mượt!",
        "Bất ngờ chưa, Gwen ở ngay đây!",
        "Đổi góc đẹp, Gwen chuẩn bị công!",
      ]),
      cafe_cuties: Object.freeze([
        "Hô biến! Gwen nhảy sang bàn mới~",
        "Gwen giao bánh siêu tốc đây!",
        "Ùm! Gwen đổi chỗ cho đỡ chán~",
      ]),
    }),
    run: Object.freeze({
      base: Object.freeze([
        "Đuổi kịp Gwen không đấy?",
        "Gwen đi tuần màn hình đây!",
        "Chạy lẹ thôi, rối chỉ mất!",
      ]),
      crystal_rose: Object.freeze([
        "Gwen bước nhanh nhưng vẫn phải xinh~",
        "Gwen dạo một vòng vườn hồng nhé.",
        "Cẩn thận kẻo vướng váy của Gwen!",
      ]),
      soul_fighter: Object.freeze([
        "Tăng tốc! Gwen lao lên trước đây!",
        "Gwen chạy nhanh như chớp luôn nè!",
        "Khởi động nhẹ trước khi Gwen đấu!",
      ]),
      cafe_cuties: Object.freeze([
        "Chờ xíu, Gwen mang trà tới ngay~",
        "Gwen lon ton đi phục vụ đây!",
        "Nhanh chân kẻo nguội bánh của Gwen!",
      ]),
    }),
    derp: Object.freeze({
      base: Object.freeze([
        "Hề hề, nhìn Gwen gì mà kỹ thế?",
        "Đừng cười! Gwen đang tấu hài đấy!",
        "Ủa, mắt Gwen sao thế này?!",
      ]),
      crystal_rose: Object.freeze([
        "Suỵt, cấm chụp mặt này của Gwen!",
        "Gwen ngố một tí vẫn xinh nha~",
        "Ủa, nét quý phái của Gwen đâu rồi?",
      ]),
      soul_fighter: Object.freeze([
        "Tuyệt chiêu mới của Gwen: Mặt ngố!",
        "Haha, Gwen đánh lạc hướng đấy!",
        "Gwen ngố vậy thôi chứ đánh gắt lắm!",
      ]),
      cafe_cuties: Object.freeze([
        "Hihi, Gwen ăn nhiều đường hơi lú~",
        "Bánh ngon quá làm Gwen nổ mắt luôn!",
        "Gwen tặng mặt ngố miễn phí nha~",
      ]),
    }),
    interact: Object.freeze({
      base: Object.freeze([
        "Chọt nữa là Gwen cắt đấy nha!",
        "Xoẹt xoẹt! Cần Gwen sửa gì nào?",
        "Chào nhé, hôm nay làm gì cùng Gwen?",
      ]),
      crystal_rose: Object.freeze([
        "Chạm nhẹ thôi, Gwen dễ vỡ lắm~",
        "Gwen rất vui được ở bên cậu.",
        "Để Gwen tỉa một đường thật đẹp nhé.",
      ]),
      soul_fighter: Object.freeze([
        "Xoẹt! Phản xạ của Gwen nhanh chưa!",
        "Muốn giao lưu vài chiêu với Gwen không?",
        "Gwen sẵn sàng rồi! Ra lệnh đi!",
      ]),
      cafe_cuties: Object.freeze([
        "Hihi, nhột Gwen quá đi mất~",
        "Chào cậu! Dùng trà hay bánh với Gwen?",
        "Gwen thêm chút ngọt cho ngày vui nhé!",
      ]),
    }),
    alarm: Object.freeze({
      base: Object.freeze([
        "Xoẹt! Hết giờ rồi, nghỉ tay thôi!",
        "Gwen cắt đứt deadline rồi nha!",
        "Dậy đi, Gwen nhắc hết giờ rồi kìa!",
      ]),
      crystal_rose: Object.freeze([
        "Chuông điểm rồi, nghỉ ngơi cùng Gwen nhé.",
        "Hết giờ rồi, Gwen mời cậu thư giãn~",
        "Khép lại phiên này thật đẹp nhé!",
      ]),
      soul_fighter: Object.freeze([
        "Keng! Hết hiệp rồi, xả hơi nào!",
        "Hết giờ! Gwen chúc mừng chiến thắng!",
        "Xong một trận rồi, nghỉ tí cùng Gwen!",
      ]),
      cafe_cuties: Object.freeze([
        "Ting ting! Đến giờ trà bánh cùng Gwen~",
        "Hết giờ rồi, Gwen thưởng ly trà nhé!",
        "Bánh chín rồi, nghỉ tay với Gwen thôi!",
      ]),
    }),
  });

  function createPicker(rng = Math.random) {
    const lastIdxByKey = Object.create(null);

    function pickLine(action, skin) {
      const bucket = SPEECH_LINES[action];
      if (!bucket) return "";
      const lines = bucket[skin] || bucket.base;
      if (!lines || !lines.length) return "";
      if (lines.length === 1) return lines[0];

      const key = `${action}:${bucket[skin] ? skin : "base"}`;
      const prevIdx = lastIdxByKey[key];
      let idx;
      if (prevIdx == null) {
        idx = Math.floor(rng() * lines.length);
      } else {
        const r = Math.floor(rng() * (lines.length - 1));
        idx = r >= prevIdx ? r + 1 : r;
      }
      lastIdxByKey[key] = idx;
      return lines[idx];
    }

    return { pickLine };
  }

  const api = {
    ACTIONS,
    SKINS,
    SPEECH_LINES,
    createPicker,
  };

  globalThis.__GWEN_SPEECH = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
