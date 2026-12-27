# Smart Grocery Backend

Tài liệu bàn giao phần Category, Unit, Food và API Admin của Lê Kim Tính: [docs/CATALOG.md](docs/CATALOG.md).

Phân quyền Admin hệ thống và API quản lý tài khoản: [docs/AUTHORIZATION.md](docs/AUTHORIZATION.md).

Đã triển khai CRUD Category, Unit, Food, API Admin, validation, phân quyền, seed và tích hợp ảnh Storage. Build, 22 test nghiệp vụ, 7 test HTTP và kiểm tra OpenAPI đã đạt trong lượt rà soát gần nhất. Xem [kết quả kiểm tra](docs/VERIFICATION.md) và [các việc còn lại](docs/CATALOG.md#10-các-việc-còn-lại-trước-khi-nghiệm-thu).

Chạy lần đầu: `npm ci`; chỉ tạo `.env` từ `.env.example` nếu chưa có file. Bổ sung `DATABASE_URL`, cấu hình JWT và email trước khi chạy toàn ứng dụng. `PORT` và `DATABASE_URL` riêng lẻ chưa đủ; Auth cấp access/refresh token khi đăng nhập thành công. Không commit `.env` hoặc thông tin đăng nhập thật.

Với Gmail, dùng `MAIL_HOST=smtp.gmail.com`, `MAIL_PORT=465`, `MAIL_USER` và `MAIL_FROM` là cùng địa chỉ Gmail; `MAIL_PASS` phải là Google App Password (không dùng mật khẩu đăng nhập Gmail). Khi triển khai trên Render, đặt các biến trong Environment của dịch vụ Backend rồi redeploy; không đưa App Password vào source code hoặc chat.

Đăng ký lưu tài khoản và mã trước, sau đó gửi email xác minh bất đồng bộ để SMTP chậm không làm timeout request. API trả `verificationEmailStatus: PENDING`; lỗi gửi email được ghi log và người dùng có thể yêu cầu gửi lại mã.

Sau khi cấu hình: `npm run db:generate`, `npm run build`, `npm run start:dev`. Chỉ chạy migration/seed khi đã xác nhận database development; đọc lưu ý về seed trong tài liệu bàn giao trước khi chạy với dữ liệu có sẵn. Kiểm thử CRUD/Storage thật vẫn đang chờ nghiệm thu.

Để thêm dữ liệu minh họa cho bộ lọc ăn kiêng/dị ứng, xác nhận `DATABASE_URL` trỏ tới database demo/development rồi chạy `npm run db:seed:meal-demo`. Seed riêng này có thể chạy lặp lại; nó tạo hoặc tái sử dụng danh mục, đơn vị, tags, allergens và thực phẩm, rồi upsert công thức chung có tiền tố `DEMO -`. Công thức sẽ hiển thị trong mọi nhóm. Seed không thay đổi tài khoản, nhóm hoặc tồn kho.

Swagger: `/it4788/docs`. Kiểm thử: `npm run test:catalog`, `npm run test:catalog:http`; sau build chạy thêm `npm run test:catalog:openapi`. Các test này không cần database thật; HTTP test dùng Prisma mock. Thao tác ảnh với dịch vụ thật cần cấu hình Supabase Storage riêng.

Postman: import [docs/catalog.postman_collection.json](docs/catalog.postman_collection.json), điền biến `token`, `groupId`, các ID liên quan.

Phần dưới là tài liệu NestJS starter gốc.

<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).
