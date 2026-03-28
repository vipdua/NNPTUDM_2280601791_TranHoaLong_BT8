var express = require("express");
var router = express.Router();
let userModel = require("../schemas/users");
let { CreateAnUserValidator, validatedResult, ModifyAnUser } = require('../utils/validateHandler')
let userController = require('../controllers/users')
let { CheckLogin, CheckRole } = require('../utils/authHandler')

// ====== IMPORT LIB ======
const XLSX = require("xlsx");
const crypto = require("crypto");
const nodemailer = require("nodemailer");
const roleModel = require("../schemas/roles");
const multer = require("multer");

const upload = multer({ storage: multer.memoryStorage() });

const transporter = nodemailer.createTransport({
    host: "sandbox.smtp.mailtrap.io",
    port: 2525,
    auth: {
        user: "fd5ac47c0189b3",
        pass: "14dbd3255e272c"
    }
});

function generatePassword(length = 16) {
    return crypto.randomBytes(length).toString("hex").slice(0, length);
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

router.get("/", CheckLogin, CheckRole("ADMIN"), async function (req, res, next) {
    let users = await userController.GetAllUser()
    res.send(users);
});

router.get("/:id", CheckLogin, CheckRole("ADMIN", "MODERATOR"), async function (req, res, next) {
    try {
        let result = await userModel
            .find({ _id: req.params.id, isDeleted: false })
        if (result.length > 0) {
            res.send(result);
        }
        else {
            res.status(404).send({ message: "id not found" });
        }
    } catch (error) {
        res.status(404).send({ message: "id not found" });
    }
});

router.post("/", CreateAnUserValidator, validatedResult, async function (req, res, next) {
    try {
        let newItem = await userController.CreateAnUser(
            req.body.username, req.body.password, req.body.email, req.body.role,
            req.body.fullName, req.body.avatarUrl, req.body.status, req.body.loginCount
        )
        let saved = await userModel.findById(newItem._id)
        res.send(saved);
    } catch (err) {
        res.status(400).send({ message: err.message });
    }
});

router.put("/:id", ModifyAnUser, validatedResult, async function (req, res, next) {
    try {
        let id = req.params.id;
        let updatedItem = await userModel.findByIdAndUpdate(id, req.body, { new: true });

        if (!updatedItem) return res.status(404).send({ message: "id not found" });

        let populated = await userModel.findById(updatedItem._id)
        res.send(populated);
    } catch (err) {
        res.status(400).send({ message: err.message });
    }
});

router.delete("/:id", async function (req, res, next) {
    try {
        let id = req.params.id;
        let updatedItem = await userModel.findByIdAndUpdate(
            id,
            { isDeleted: true },
            { new: true }
        );
        if (!updatedItem) {
            return res.status(404).send({ message: "id not found" });
        }
        res.send(updatedItem);
    } catch (err) {
        res.status(400).send({ message: err.message });
    }
});

router.post("/import", async function (req, res, next) {
    upload.single("file")(req, res, async function (err) {
        try {
            if (err) {
                return res.status(400).send({ message: err.message });
            }

            if (!req.file) {
                return res.status(400).send({ message: "File is required" });
            }

            const workbook = XLSX.read(req.file.buffer, { type: "buffer" });
            const sheet = workbook.Sheets[workbook.SheetNames[0]];
            const data = XLSX.utils.sheet_to_json(sheet);

            const role = await roleModel.findOne({ name: "user" });
            if (!role) {
                return res.status(400).send({ message: "Role 'user' not found" });
            }

            let results = [];

            for (let item of data) {

                let exist = await userController.GetAnUserByEmail(item.email);
                if (exist) continue;

                let password = generatePassword(16);

                let newUser = await userController.CreateAnUser(
                    item.username,
                    password,
                    item.email,
                    role._id,
                    null,
                    item.fullName || "",
                    "",
                    true,
                    0
                );

                try {
                    await transporter.sendMail({
                        from: '"Admin" <admin@example.com>',
                        to: item.email,
                        subject: "Tài khoản của bạn",
                        text: `Password của bạn là: ${password}`
                    });
                } catch (mailErr) {
                    console.log("Mail error:", mailErr.message);
                }

                await sleep(1000);

                results.push({
                    username: item.username,
                    email: item.email
                });
            }

            res.send({
                message: "Import success",
                total: results.length,
                data: results
            });

        } catch (err) {
            res.status(500).send({ message: err.message });
        }
    });
});

module.exports = router;