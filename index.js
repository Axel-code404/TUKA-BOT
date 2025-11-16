require('dotenv').config();

const { Client, GatewayIntentBits, SlashCommandBuilder, PermissionFlagsBits, ChannelType, ActionRowBuilder, StringSelectMenuBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');
const cron = require('node-cron');
const db = require('./database');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMembers
  ]
});

const DISCORD_TOKEN = process.env.DISCORD_BOT_TOKEN;

if (!DISCORD_TOKEN) {
  console.error('DISCORD_BOT_TOKEN環境変数が設定されていません');
  process.exit(1);
}

function getCurrencyUnit(guildId) {
  return db.getSetting(`currency_unit_${guildId}`, 'コイン');
}

function hasPermission(member, guildId) {
  if (member.permissions.has(PermissionFlagsBits.Administrator)) {
    return true;
  }
  const permRoleId = db.getSetting(`perm_role_${guildId}`);
  if (permRoleId && member.roles.cache.has(permRoleId)) {
    return true;
  }
  return false;
}

function hasInterviewPermission(member, guildId) {
  if (member.permissions.has(PermissionFlagsBits.Administrator)) {
    return true;
  }
  const permRoleId = db.getSetting(`interview_perm_role_${guildId}`);
  if (permRoleId && member.roles.cache.has(permRoleId)) {
    return true;
  }
  return false;
}

async function logAction(guild, channelKey, message) {
  const channelId = db.getSetting(`${channelKey}_${guild.id}`);
  if (channelId) {
    const channel = await guild.channels.fetch(channelId).catch(() => null);
    if (channel) {
      await channel.send(message).catch(console.error);
    }
  }
}

client.once('clientReady', async () => {
  console.log(`${client.user.tag}でログインしました`);

  const commands = [
    new SlashCommandBuilder()
      .setName('送金')
      .setDescription('ユーザーに通貨を送金します')
      .addUserOption(option => option.setName('ユーザー').setDescription('送金先のユーザー').setRequired(true))
      .addIntegerOption(option => option.setName('金額').setDescription('送金する金額').setRequired(true).setMinValue(1)),

    new SlashCommandBuilder()
      .setName('残高確認')
      .setDescription('自分の残高を確認します'),

    new SlashCommandBuilder()
      .setName('通貨単位')
      .setDescription('通貨の単位を設定します（管理者のみ）')
      .addStringOption(option => option.setName('単位').setDescription('通貨の単位').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    new SlashCommandBuilder()
      .setName('付与')
      .setDescription('ユーザーに通貨を付与します（管理者・許可ロール）')
      .addUserOption(option => option.setName('ユーザー').setDescription('付与先のユーザー').setRequired(true))
      .addIntegerOption(option => option.setName('金額').setDescription('付与する金額').setRequired(true).setMinValue(1))
      .setDefaultMemberPermissions(0),

    new SlashCommandBuilder()
      .setName('減額')
      .setDescription('ユーザーの通貨を減額します（管理者・許可ロール）')
      .addUserOption(option => option.setName('ユーザー').setDescription('減額するユーザー').setRequired(true))
      .addIntegerOption(option => option.setName('金額').setDescription('減額する金額').setRequired(true).setMinValue(1))
      .setDefaultMemberPermissions(0),

    new SlashCommandBuilder()
      .setName('付与減額許可ロール')
      .setDescription('付与・減額を使用できるロールを設定します（管理者のみ）')
      .addRoleOption(option => option.setName('ロール').setDescription('許可するロール').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    new SlashCommandBuilder()
      .setName('有料vc自販機作成')
      .setDescription('有料VC自販機を作成します（管理者・許可ロール）')
      .addStringOption(option => option.setName('自販機名').setDescription('自販機の名前').setRequired(true))
      .setDefaultMemberPermissions(0),

    new SlashCommandBuilder()
      .setName('有料vcコース設定')
      .setDescription('有料VCコースを設定します（管理者・許可ロール）')
      .addIntegerOption(option => option.setName('自販機id').setDescription('登録先の自販機ID').setRequired(true).setMinValue(1))
      .addStringOption(option => option.setName('コースタイトル').setDescription('コースのタイトル').setRequired(true))
      .addIntegerOption(option => option.setName('値段').setDescription('コースの値段').setRequired(true).setMinValue(1))
      .addIntegerOption(option => option.setName('最大人数').setDescription('VCの最大人数').setRequired(true).setMinValue(1))
      .addIntegerOption(option => option.setName('制限時間').setDescription('VC制限時間（分）').setRequired(true).setMinValue(1))
      .addStringOption(option => option.setName('カテゴリid').setDescription('作成先カテゴリID').setRequired(true))
      .setDefaultMemberPermissions(0),

    new SlashCommandBuilder()
      .setName('有料vc自販機設置')
      .setDescription('有料VC自販機を設置します（管理者・許可ロール）')
      .addIntegerOption(option => option.setName('自販機id').setDescription('設置する自販機ID').setRequired(true).setMinValue(1))
      .addStringOption(option => option.setName('タイトル').setDescription('自販機パネルのタイトル').setRequired(true))
      .addStringOption(option => option.setName('説明').setDescription('自販機パネルの説明').setRequired(true))
      .setDefaultMemberPermissions(0),

    new SlashCommandBuilder()
      .setName('自動付与vc設定')
      .setDescription('VCで自動付与を設定します（管理者・許可ロール）')
      .addChannelOption(option => option.setName('vc').setDescription('自動付与するVC').setRequired(true).addChannelTypes(ChannelType.GuildVoice))
      .addIntegerOption(option => option.setName('付与金額').setDescription('1分間に付与する金額').setRequired(true).setMinValue(1))
      .setDefaultMemberPermissions(0),

    new SlashCommandBuilder()
      .setName('ゴールデンタイム設定')
      .setDescription('ゴールデンタイムを設定します（管理者・許可ロール）')
      .addIntegerOption(option => option.setName('開始時間').setDescription('開始時間（0-23時）').setRequired(true).setMinValue(0).setMaxValue(23))
      .addIntegerOption(option => option.setName('終了時間').setDescription('終了時間（0-23時）').setRequired(true).setMinValue(0).setMaxValue(23))
      .setDefaultMemberPermissions(0),

    new SlashCommandBuilder()
      .setName('面接通貨設定')
      .setDescription('面接通貨の設定をします（管理者のみ）')
      .addRoleOption(option => option.setName('外すロール').setDescription('外すロール').setRequired(true))
      .addRoleOption(option => option.setName('つけるロール').setDescription('つけるロール').setRequired(true))
      .addIntegerOption(option => option.setName('付与金額').setDescription('付与金額').setRequired(true).setMinValue(1))
      .addChannelOption(option => option.setName('ログチャンネル').setDescription('ログチャンネル').setRequired(true).addChannelTypes(ChannelType.GuildText))
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    new SlashCommandBuilder()
      .setName('面接通貨')
      .setDescription('面接通貨を実行します（VC内のみ、管理者・許可ロール）')
      .setDefaultMemberPermissions(0),

    new SlashCommandBuilder()
      .setName('面接通貨許可ロール')
      .setDescription('面接通貨を使用できるロールを設定します（管理者のみ）')
      .addRoleOption(option => option.setName('ロール').setDescription('許可するロール').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

    new SlashCommandBuilder()
      .setName('ロール別引き落とし設定')
      .setDescription('ロール別の月次引き落としを設定します（管理者・許可ロール）')
      .addRoleOption(option => option.setName('ロール').setDescription('対象ロール').setRequired(true))
      .addIntegerOption(option => option.setName('金額').setDescription('引き落とし金額').setRequired(true).setMinValue(1))
      .setDefaultMemberPermissions(0),

    new SlashCommandBuilder()
      .setName('付与ログ')
      .setDescription('付与ログチャンネルを設定します（管理者・許可ロール）')
      .addChannelOption(option => option.setName('チャンネル').setDescription('ログチャンネル').setRequired(true).addChannelTypes(ChannelType.GuildText))
      .setDefaultMemberPermissions(0),

    new SlashCommandBuilder()
      .setName('減額ログ')
      .setDescription('減額ログチャンネルを設定します（管理者・許可ロール）')
      .addChannelOption(option => option.setName('チャンネル').setDescription('ログチャンネル').setRequired(true).addChannelTypes(ChannelType.GuildText))
      .setDefaultMemberPermissions(0),

    new SlashCommandBuilder()
      .setName('送金ログ')
      .setDescription('送金ログチャンネルを設定します（管理者・許可ロール）')
      .addChannelOption(option => option.setName('チャンネル').setDescription('ログチャンネル').setRequired(true).addChannelTypes(ChannelType.GuildText))
      .setDefaultMemberPermissions(0),

    new SlashCommandBuilder()
      .setName('有料vc購入ログ')
      .setDescription('有料VC購入ログチャンネルを設定します（管理者・許可ロール）')
      .addChannelOption(option => option.setName('チャンネル').setDescription('ログチャンネル').setRequired(true).addChannelTypes(ChannelType.GuildText))
      .setDefaultMemberPermissions(0),

    new SlashCommandBuilder()
      .setName('ランキング')
      .setDescription('通貨残高ランキングを表示します'),

    new SlashCommandBuilder()
      .setName('ロール対象一括付与')
      .setDescription('ロール所持者全員に通貨を付与します（管理者・許可ロール）')
      .addRoleOption(option => option.setName('ロール').setDescription('対象ロール').setRequired(true))
      .addIntegerOption(option => option.setName('金額').setDescription('付与金額').setRequired(true).setMinValue(1))
      .setDefaultMemberPermissions(0),

    new SlashCommandBuilder()
      .setName('ユーザー追加')
      .setDescription('VCにユーザーを追加します（VC作成者のみ）')
      .addUserOption(option => option.setName('ユーザー').setDescription('追加するユーザー').setRequired(true)),

    new SlashCommandBuilder()
      .setName('ユーザー除外')
      .setDescription('VCからユーザーを除外します（VC作成者のみ）')
      .addUserOption(option => option.setName('ユーザー').setDescription('除外するユーザー').setRequired(true))
  ];

  for (const guild of client.guilds.cache.values()) {
    await guild.commands.set(commands);
    console.log(`${guild.name}にコマンドを登録しました`);
  }
});

client.on('interactionCreate', async interaction => {
  if (interaction.isCommand()) {
    const { commandName, options, member, guild } = interaction;
    const guildId = guild.id;
    const unit = getCurrencyUnit(guildId);

    try {
      if (commandName === '送金') {
        const target = options.getUser('ユーザー');
        const amount = options.getInteger('金額');

        if (target.id === member.id) {
          return interaction.reply({ content: '自分自身には送金できません', ephemeral: true });
        }

        const senderBalance = db.getBalance(guildId, member.id);
        if (senderBalance < amount) {
          return interaction.reply({ content: `残高が不足しています（残高: ${senderBalance}${unit}）`, ephemeral: true });
        }

        db.subtractBalance(guildId, member.id, amount);
        db.addBalance(guildId, target.id, amount);

        await interaction.reply({ content: `<@${target.id}>に${amount}${unit}を送金しました`, ephemeral: true });
        await logAction(guild, 'transfer_log', `<@${member.id}>が<@${target.id}>に${amount}${unit}を送金しました`);
      }

      else if (commandName === '残高確認') {
        const balance = db.getBalance(guildId, member.id);
        await interaction.reply({ content: `あなたの残高: ${balance}${unit}`, ephemeral: true });
      }

      else if (commandName === '通貨単位') {
        if (!hasPermission(member, guildId)) {
          return interaction.reply({ content: '権限がありません', ephemeral: true });
        }

        const newUnit = options.getString('単位');
        db.setSetting(`currency_unit_${guildId}`, newUnit);
        await interaction.reply({ content: `通貨単位を「${newUnit}」に設定しました`, ephemeral: true });
      }

      else if (commandName === '付与') {
        if (!hasPermission(member, guildId)) {
          return interaction.reply({ content: '権限がありません', ephemeral: true });
        }

        const target = options.getUser('ユーザー');
        const amount = options.getInteger('金額');

        db.addBalance(guildId, target.id, amount);
        await interaction.reply({ content: `<@${target.id}>に${amount}${unit}を付与しました`, ephemeral: true });
        await logAction(guild, 'grant_log', `<@${member.id}>が<@${target.id}>に${amount}${unit}を付与しました`);
      }

      else if (commandName === '減額') {
        if (!hasPermission(member, guildId)) {
          return interaction.reply({ content: '権限がありません', ephemeral: true });
        }

        const target = options.getUser('ユーザー');
        const amount = options.getInteger('金額');

        db.subtractBalance(guildId, target.id, amount);
        await interaction.reply({ content: `<@${target.id}>から${amount}${unit}を減額しました`, ephemeral: true });
        await logAction(guild, 'deduct_log', `<@${member.id}>が<@${target.id}>から${amount}${unit}を減額しました`);
      }

      else if (commandName === '付与減額許可ロール') {
        const role = options.getRole('ロール');
        db.setSetting(`perm_role_${guildId}`, role.id);
        await interaction.reply({ content: `<@&${role.id}>を付与・減額許可ロールに設定しました`, ephemeral: true });
      }

      else if (commandName === '有料vc自販機作成') {
        if (!hasPermission(member, guildId)) {
          return interaction.reply({ content: '権限がありません', ephemeral: true });
        }

        const name = options.getString('自販機名');
        const machineId = db.createVendingMachine(name, guildId);
        await interaction.reply({ content: `自販機「${name}」を作成しました（ID: ${machineId}）`, ephemeral: true });
      }

      else if (commandName === '有料vcコース設定') {
        if (!hasPermission(member, guildId)) {
          return interaction.reply({ content: '権限がありません', ephemeral: true });
        }

        const machineId = options.getInteger('自販機id');
        const title = options.getString('コースタイトル');
        const price = options.getInteger('値段');
        const maxUsers = options.getInteger('最大人数');
        const timeLimit = options.getInteger('制限時間');
        const categoryId = options.getString('カテゴリid');

        const machines = db.getVendingMachines(guildId);
        const machine = machines.find(m => m.id === machineId);

        if (!machine) {
          return interaction.reply({ content: 'エラー: 指定された自販機が存在しません', ephemeral: true });
        }

        const courseId = db.addCourse(machineId, title, price, maxUsers, timeLimit, categoryId);
        await interaction.reply({ content: `コース「${title}」を自販機ID:${machineId}に登録しました（コースID: ${courseId}）`, ephemeral: true });
      }

      else if (commandName === '有料vc自販機設置') {
        if (!hasPermission(member, guildId)) {
          return interaction.reply({ content: '権限がありません', ephemeral: true });
        }

        const machineId = options.getInteger('自販機id');
        const title = options.getString('タイトル');
        const description = options.getString('説明');
        const courses = db.getCoursesByMachine(machineId);

        if (courses.length === 0) {
          return interaction.reply({ content: 'エラー: この自販機にはコースが登録されていません', ephemeral: true });
        }

        const selectOptions = courses.map(course => ({
          label: course.title,
          description: `${course.price}${unit} - ${course.time_limit}分 - 最大${course.max_users}人`,
          value: course.id.toString()
        }));

        const selectMenu = new StringSelectMenuBuilder()
          .setCustomId(`vending_${machineId}`)
          .setPlaceholder('コースを選択してください')
          .addOptions(selectOptions);

        const row = new ActionRowBuilder().addComponents(selectMenu);

        const embed = new EmbedBuilder()
          .setTitle(title)
          .setDescription(description)
          .setColor(0x00AE86);

        const message = await interaction.channel.send({ embeds: [embed], components: [row] });
        db.addVendingPanel(message.id, machineId, interaction.channel.id, guildId, title, description);

        await interaction.reply({ content: '自販機を設置しました', ephemeral: true });
      }

      else if (commandName === '自動付与vc設定') {
        if (!hasPermission(member, guildId)) {
          return interaction.reply({ content: '権限がありません', ephemeral: true });
        }

        const channel = options.getChannel('vc');
        const reward = options.getInteger('付与金額');

        if (channel.type !== ChannelType.GuildVoice) {
          return interaction.reply({ content: 'エラー: ボイスチャンネルを指定してください', ephemeral: true });
        }

        db.setAutoRewardChannel(guildId, channel.id, reward);

        await interaction.reply({ content: `<#${channel.id}>に自動付与を設定しました（${reward}${unit}/分）`, ephemeral: true });
      }

      else if (commandName === 'ゴールデンタイム設定') {
        if (!hasPermission(member, guildId)) {
          return interaction.reply({ content: '権限がありません', ephemeral: true });
        }

        const startHour = options.getInteger('開始時間');
        const endHour = options.getInteger('終了時間');

        db.setSetting(`golden_start_${guildId}`, startHour.toString());
        db.setSetting(`golden_end_${guildId}`, endHour.toString());

        await interaction.reply({ content: `ゴールデンタイムを${startHour}時～${endHour}時に設定しました`, ephemeral: true });
      }

      else if (commandName === '面接通貨設定') {
        const removeRole = options.getRole('外すロール');
        const addRole = options.getRole('つけるロール');
        const amount = options.getInteger('付与金額');
        const logChannel = options.getChannel('ログチャンネル');

        db.setSetting(`interview_remove_role_${guildId}`, removeRole.id);
        db.setSetting(`interview_add_role_${guildId}`, addRole.id);
        db.setSetting(`interview_amount_${guildId}`, amount.toString());
        db.setSetting(`interview_log_${guildId}`, logChannel.id);

        await interaction.reply({ content: '面接通貨の設定を更新しました', ephemeral: true });
      }

      else if (commandName === '面接通貨') {
        if (!hasInterviewPermission(member, guildId)) {
          return interaction.reply({ content: '権限がありません', ephemeral: true });
        }

        const voiceChannel = member.voice.channel;
        if (!voiceChannel) {
          return interaction.reply({ content: 'エラー: VC内で使用してください', ephemeral: true });
        }

        const removeRoleId = db.getSetting(`interview_remove_role_${guildId}`);
        const addRoleId = db.getSetting(`interview_add_role_${guildId}`);
        const amount = parseInt(db.getSetting(`interview_amount_${guildId}`, '0'));
        const logChannelId = db.getSetting(`interview_log_${guildId}`);

        if (!removeRoleId || !addRoleId) {
          return interaction.reply({ content: 'エラー: 面接通貨の設定が完了していません', ephemeral: true });
        }

        const logChannel = await guild.channels.fetch(logChannelId).catch(() => null);
        const members = voiceChannel.members.filter(m => m.roles.cache.has(removeRoleId));

        for (const [, targetMember] of members) {
          await targetMember.roles.remove(removeRoleId).catch(console.error);
          await targetMember.roles.add(addRoleId).catch(console.error);
          db.addBalance(guildId, targetMember.id, amount);

          if (logChannel) {
            await logChannel.send(`<@${targetMember.id}>に${amount}${unit}付与`).catch(console.error);
          }
        }

        await interaction.reply({ content: `${members.size}人に面接通貨を実行しました`, ephemeral: true });
      }

      else if (commandName === '面接通貨許可ロール') {
        const role = options.getRole('ロール');
        db.setSetting(`interview_perm_role_${guildId}`, role.id);
        await interaction.reply({ content: `<@&${role.id}>を面接通貨許可ロールに設定しました`, ephemeral: true });
      }

      else if (commandName === 'ロール別引き落とし設定') {
        if (!hasPermission(member, guildId)) {
          return interaction.reply({ content: '権限がありません', ephemeral: true });
        }

        const role = options.getRole('ロール');
        const amount = options.getInteger('金額');

        db.setRoleDeduction(guildId, role.id, amount);

        const members = await guild.members.fetch();
        const now = Date.now();
        const oneMonthLater = now + 30 * 24 * 60 * 60 * 1000;

        for (const [, guildMember] of members) {
          if (guildMember.roles.cache.has(role.id)) {
            db.setDeductionTracking(guildId, guildMember.id, role.id, oneMonthLater);
          }
        }

        await interaction.reply({ content: `<@&${role.id}>の引き落としを設定しました（${amount}${unit}/月）`, ephemeral: true });
      }

      else if (commandName === '付与ログ') {
        if (!hasPermission(member, guildId)) {
          return interaction.reply({ content: '権限がありません', ephemeral: true });
        }

        const channel = options.getChannel('チャンネル');
        db.setSetting(`grant_log_${guildId}`, channel.id);
        await interaction.reply({ content: `付与ログチャンネルを<#${channel.id}>に設定しました`, ephemeral: true });
      }

      else if (commandName === '減額ログ') {
        if (!hasPermission(member, guildId)) {
          return interaction.reply({ content: '権限がありません', ephemeral: true });
        }

        const channel = options.getChannel('チャンネル');
        db.setSetting(`deduct_log_${guildId}`, channel.id);
        await interaction.reply({ content: `減額ログチャンネルを<#${channel.id}>に設定しました`, ephemeral: true });
      }

      else if (commandName === '送金ログ') {
        if (!hasPermission(member, guildId)) {
          return interaction.reply({ content: '権限がありません', ephemeral: true });
        }

        const channel = options.getChannel('チャンネル');
        db.setSetting(`transfer_log_${guildId}`, channel.id);
        await interaction.reply({ content: `送金ログチャンネルを<#${channel.id}>に設定しました`, ephemeral: true });
      }

      else if (commandName === '有料vc購入ログ') {
        if (!hasPermission(member, guildId)) {
          return interaction.reply({ content: '権限がありません', ephemeral: true });
        }

        const channel = options.getChannel('チャンネル');
        db.setSetting(`vc_purchase_log_${guildId}`, channel.id);
        await interaction.reply({ content: `有料VC購入ログチャンネルを<#${channel.id}>に設定しました`, ephemeral: true });
      }

      else if (commandName === 'ランキング') {
        const balances = db.getAllBalances(guildId);
        
        if (balances.length === 0) {
          return interaction.reply({ content: 'ランキングデータがありません', ephemeral: true });
        }

        const pageSize = 10;
        const totalPages = Math.ceil(balances.length / pageSize);
        
        async function showPage(page, msg) {
          const start = page * pageSize;
          const end = start + pageSize;
          const pageData = balances.slice(start, end);

          const embed = new EmbedBuilder()
            .setTitle('💰 通貨残高ランキング')
            .setDescription(pageData.map((item, idx) => {
              const rank = start + idx + 1;
              return `**${rank}位** <@${item.user_id}>: ${item.balance}${unit}`;
            }).join('\n'))
            .setFooter({ text: `ページ ${page + 1}/${totalPages}` })
            .setColor(0xFFD700);

          const row = new ActionRowBuilder();
          
          if (page > 0) {
            row.addComponents(
              new ButtonBuilder()
                .setCustomId(`ranking_prev_${page}_${guildId}`)
                .setLabel('前のページ')
                .setStyle(ButtonStyle.Primary)
            );
          }
          
          if (page < totalPages - 1) {
            row.addComponents(
              new ButtonBuilder()
                .setCustomId(`ranking_next_${page}_${guildId}`)
                .setLabel('次のページ')
                .setStyle(ButtonStyle.Primary)
            );
          }

          const components = row.components.length > 0 ? [row] : [];
          
          if (msg) {
            await msg.update({ embeds: [embed], components });
          } else {
            await interaction.reply({ embeds: [embed], components });
          }
        }

        await showPage(0);
      }

      else if (commandName === 'ロール対象一括付与') {
        if (!hasPermission(member, guildId)) {
          return interaction.reply({ content: '権限がありません', ephemeral: true });
        }

        const role = options.getRole('ロール');
        const amount = options.getInteger('金額');

        const members = await guild.members.fetch();
        let count = 0;

        for (const [, guildMember] of members) {
          if (guildMember.roles.cache.has(role.id)) {
            db.addBalance(guildId, guildMember.id, amount);
            count++;
          }
        }

        await interaction.reply({ content: `<@&${role.id}>の${count}人に${amount}${unit}を付与しました`, ephemeral: true });
        await logAction(guild, 'grant_log', `<@${member.id}>が<@&${role.id}>に${amount}${unit}を一括付与しました`);
      }

      else if (commandName === 'ユーザー追加') {
        const targetUser = options.getUser('ユーザー');
        
        const freshMember = await guild.members.fetch(member.id);
        const voiceChannel = freshMember.voice.channel;

        if (!voiceChannel) {
          return interaction.reply({ content: 'エラー: VCに接続していません', ephemeral: true });
        }

        console.log(`[ユーザー追加] コマンド実行 - User: ${member.id}, VC ID: ${voiceChannel.id}, VC名: ${voiceChannel.name}`);
        
        const activeVC = db.getActiveVC(voiceChannel.id);
        console.log(`[ユーザー追加] データベース検索結果:`, activeVC);
        
        if (!activeVC) {
          console.error(`[ユーザー追加エラー] 有料VCとして登録されていません - VC ID: ${voiceChannel.id}, User: ${member.id}`);
          
          const allActiveVCs = db.db.prepare('SELECT channel_id, owner_id FROM active_vcs WHERE guild_id = ?').all(guildId);
          console.log(`[デバッグ] このサーバーの全有料VC:`, allActiveVCs);
          
          return interaction.reply({ 
            content: `エラー: このVCは有料VCではありません\nVC ID: ${voiceChannel.id}\nVC名: ${voiceChannel.name}\n\nデバッグ情報がログに出力されました。管理者に連絡してください。`, 
            ephemeral: true 
          });
        }

        console.log(`[ユーザー追加] 有料VC確認OK - Owner: ${activeVC.owner_id}, 実行者: ${member.id}`);

        if (activeVC.owner_id !== member.id) {
          return interaction.reply({ content: 'エラー: あなたはこのVCの作成者ではありません', ephemeral: true });
        }

        await voiceChannel.permissionOverwrites.create(targetUser.id, {
          ViewChannel: true,
          Connect: true,
          Speak: true,
          Stream: true
        });

        console.log(`[ユーザー追加] 成功 - VC: ${voiceChannel.id}, 追加ユーザー: ${targetUser.id}`);
        await interaction.reply({ content: `<@${targetUser.id}>を<#${voiceChannel.id}>に追加しました`, ephemeral: true });
      }

      else if (commandName === 'ユーザー除外') {
        const targetUser = options.getUser('ユーザー');
        
        const freshMember = await guild.members.fetch(member.id);
        const voiceChannel = freshMember.voice.channel;

        if (!voiceChannel) {
          return interaction.reply({ content: 'エラー: VCに接続していません', ephemeral: true });
        }

        console.log(`[ユーザー除外] コマンド実行 - User: ${member.id}, VC ID: ${voiceChannel.id}, VC名: ${voiceChannel.name}`);
        
        const activeVC = db.getActiveVC(voiceChannel.id);
        console.log(`[ユーザー除外] データベース検索結果:`, activeVC);
        
        if (!activeVC) {
          console.error(`[ユーザー除外エラー] 有料VCとして登録されていません - VC ID: ${voiceChannel.id}, User: ${member.id}`);
          
          const allActiveVCs = db.db.prepare('SELECT channel_id, owner_id FROM active_vcs WHERE guild_id = ?').all(guildId);
          console.log(`[デバッグ] このサーバーの全有料VC:`, allActiveVCs);
          
          return interaction.reply({ 
            content: `エラー: このVCは有料VCではありません\nVC ID: ${voiceChannel.id}\nVC名: ${voiceChannel.name}\n\nデバッグ情報がログに出力されました。管理者に連絡してください。`, 
            ephemeral: true 
          });
        }

        console.log(`[ユーザー除外] 有料VC確認OK - Owner: ${activeVC.owner_id}, 実行者: ${member.id}`);

        if (activeVC.owner_id !== member.id) {
          return interaction.reply({ content: 'エラー: あなたはこのVCの作成者ではありません', ephemeral: true });
        }

        if (targetUser.id === member.id) {
          return interaction.reply({ content: 'エラー: 自分自身を除外することはできません', ephemeral: true });
        }

        await voiceChannel.permissionOverwrites.create(targetUser.id, {
          ViewChannel: false,
          Connect: false,
          Speak: false,
          Stream: false
        });

        const targetMember = await guild.members.fetch(targetUser.id).catch(() => null);
        if (targetMember && targetMember.voice.channel && targetMember.voice.channel.id === voiceChannel.id) {
          await targetMember.voice.disconnect();
        }

        console.log(`[ユーザー除外] 成功 - VC: ${voiceChannel.id}, 除外ユーザー: ${targetUser.id}`);
        await interaction.reply({ content: `<@${targetUser.id}>を<#${voiceChannel.id}>から除外しました`, ephemeral: true });
      }

    } catch (error) {
      console.error(error);
      await interaction.reply({ content: 'エラーが発生しました', ephemeral: true }).catch(console.error);
    }
  }

  else if (interaction.isStringSelectMenu()) {
    const { customId, values, member, guild } = interaction;
    const guildId = guild.id;
    const unit = getCurrencyUnit(guildId);

    if (customId.startsWith('vending_')) {
      const courseId = parseInt(values[0]);
      const course = db.getCourse(courseId);

      if (!course) {
        return interaction.reply({ content: 'エラー: コースが見つかりません', ephemeral: true });
      }

      const balance = db.getBalance(guildId, member.id);
      if (balance < course.price) {
        return interaction.reply({ content: `残高が不足しています（必要: ${course.price}${unit}、残高: ${balance}${unit}）`, ephemeral: true });
      }

      const category = await guild.channels.fetch(course.category_id).catch(() => null);
      if (!category || category.type !== ChannelType.GuildCategory) {
        return interaction.reply({ content: 'エラー: カテゴリが見つかりません', ephemeral: true });
      }

      db.subtractBalance(guildId, member.id, course.price);

      const vcName = member.displayName;
      const vc = await guild.channels.create({
        name: vcName,
        type: ChannelType.GuildVoice,
        parent: category.id,
        userLimit: course.max_users,
        permissionOverwrites: [
          {
            id: member.id,
            allow: [
              PermissionFlagsBits.ViewChannel,
              PermissionFlagsBits.Connect,
              PermissionFlagsBits.Speak,
              PermissionFlagsBits.Stream
            ]
          }
        ]
      });

      const now = Date.now();
      const deleteAt = now + course.time_limit * 60 * 1000;
      
      console.log(`[VC購入] VC作成完了 - ID: ${vc.id}, Owner: ${member.id}, Guild: ${guildId}, DeleteAt: ${new Date(deleteAt).toISOString()}`);
      
      try {
        db.addActiveVC(vc.id, member.id, guildId, now, deleteAt);
        console.log(`[VC購入] データベース登録完了 - ID: ${vc.id}`);
        
        const checkVC = db.getActiveVC(vc.id);
        if (!checkVC) {
          console.error(`[VC購入エラー] データベース登録の確認に失敗 - ID: ${vc.id}`);
          await interaction.reply({ 
            content: `エラー: VCを作成しましたが、データベース登録に失敗しました。管理者に連絡してください。\nVC: <#${vc.id}>`, 
            ephemeral: true 
          });
          return;
        }
        console.log(`[VC購入] 登録確認成功 - ID: ${vc.id}, Owner: ${checkVC.owner_id}`);
      } catch (error) {
        console.error(`[VC購入エラー] データベース登録中にエラー発生 - ID: ${vc.id}, エラー:`, error);
        await interaction.reply({ 
          content: `エラー: VCを作成しましたが、データベース登録に失敗しました。管理者に連絡してください。\nVC: <#${vc.id}>\nエラー: ${error.message}`, 
          ephemeral: true 
        });
        return;
      }

      await interaction.reply({ content: `${course.title}を購入しました（${course.price}${unit}）\nVC: <#${vc.id}>`, ephemeral: true });
      await logAction(guild, 'vc_purchase_log', `<@${member.id}>が${course.title}を購入しました`);
    }
  }

  else if (interaction.isButton()) {
    const { customId } = interaction;

    if (customId.startsWith('ranking_next_')) {
      const parts = customId.split('_');
      const currentPage = parseInt(parts[2]);
      const guildId = parts[3];
      const balances = db.getAllBalances(guildId);
      const pageSize = 10;
      const totalPages = Math.ceil(balances.length / pageSize);
      const nextPage = currentPage + 1;
      const unit = getCurrencyUnit(guildId);

      if (nextPage >= totalPages) return;

      const start = nextPage * pageSize;
      const end = start + pageSize;
      const pageData = balances.slice(start, end);

      const embed = new EmbedBuilder()
        .setTitle('💰 通貨残高ランキング')
        .setDescription(pageData.map((item, idx) => {
          const rank = start + idx + 1;
          return `**${rank}位** <@${item.user_id}>: ${item.balance}${unit}`;
        }).join('\n'))
        .setFooter({ text: `ページ ${nextPage + 1}/${totalPages}` })
        .setColor(0xFFD700);

      const row = new ActionRowBuilder();
      
      if (nextPage > 0) {
        row.addComponents(
          new ButtonBuilder()
            .setCustomId(`ranking_prev_${nextPage}_${guildId}`)
            .setLabel('前のページ')
            .setStyle(ButtonStyle.Primary)
        );
      }
      
      if (nextPage < totalPages - 1) {
        row.addComponents(
          new ButtonBuilder()
            .setCustomId(`ranking_next_${nextPage}_${guildId}`)
            .setLabel('次のページ')
            .setStyle(ButtonStyle.Primary)
        );
      }

      await interaction.update({ embeds: [embed], components: [row] });
    }

    else if (customId.startsWith('ranking_prev_')) {
      const parts = customId.split('_');
      const currentPage = parseInt(parts[2]);
      const guildId = parts[3];
      const balances = db.getAllBalances(guildId);
      const pageSize = 10;
      const totalPages = Math.ceil(balances.length / pageSize);
      const prevPage = currentPage - 1;
      const unit = getCurrencyUnit(guildId);

      if (prevPage < 0) return;

      const start = prevPage * pageSize;
      const end = start + pageSize;
      const pageData = balances.slice(start, end);

      const embed = new EmbedBuilder()
        .setTitle('💰 通貨残高ランキング')
        .setDescription(pageData.map((item, idx) => {
          const rank = start + idx + 1;
          return `**${rank}位** <@${item.user_id}>: ${item.balance}${unit}`;
        }).join('\n'))
        .setFooter({ text: `ページ ${prevPage + 1}/${totalPages}` })
        .setColor(0xFFD700);

      const row = new ActionRowBuilder();
      
      if (prevPage > 0) {
        row.addComponents(
          new ButtonBuilder()
            .setCustomId(`ranking_prev_${prevPage}_${guildId}`)
            .setLabel('前のページ')
            .setStyle(ButtonStyle.Primary)
        );
      }
      
      if (prevPage < totalPages - 1) {
        row.addComponents(
          new ButtonBuilder()
            .setCustomId(`ranking_next_${prevPage}_${guildId}`)
            .setLabel('次のページ')
            .setStyle(ButtonStyle.Primary)
        );
      }

      await interaction.update({ embeds: [embed], components: [row] });
    }
  }
});

client.on('guildMemberUpdate', async (oldMember, newMember) => {
  const guildId = newMember.guild.id;
  const roleDeductions = db.getRoleDeductions(guildId);

  for (const deduction of roleDeductions) {
    const hadRole = oldMember.roles.cache.has(deduction.role_id);
    const hasRole = newMember.roles.cache.has(deduction.role_id);

    if (!hadRole && hasRole) {
      const oneMonthLater = Date.now() + 30 * 24 * 60 * 60 * 1000;
      db.setDeductionTracking(guildId, newMember.id, deduction.role_id, oneMonthLater);
    } else if (hadRole && !hasRole) {
      db.removeDeductionTracking(guildId, newMember.id, deduction.role_id);
    }
  }
});

function isGoldenTime(guildId) {
  const startHour = parseInt(db.getSetting(`golden_start_${guildId}`, '-1'));
  const endHour = parseInt(db.getSetting(`golden_end_${guildId}`, '-1'));
  
  if (startHour === -1 || endHour === -1) return false;

  const now = new Date();
  const jstOffset = 9 * 60;
  const jstTime = new Date(now.getTime() + (jstOffset + now.getTimezoneOffset()) * 60000);
  const currentHour = jstTime.getHours();

  if (startHour <= endHour) {
    return currentHour >= startHour && currentHour < endHour;
  } else {
    return currentHour >= startHour || currentHour < endHour;
  }
}

cron.schedule('* * * * *', async () => {
  for (const guild of client.guilds.cache.values()) {
    const guildId = guild.id;
    const categories = db.getAutoRewardCategories(guildId);
    const channels = db.getAutoRewardChannels(guildId);
    const multiplier = isGoldenTime(guildId) ? 2 : 1;

    for (const cat of categories) {
      const category = await guild.channels.fetch(cat.category_id).catch(() => null);
      if (!category) continue;

      const categoryChannels = guild.channels.cache.filter(ch => 
        ch.type === ChannelType.GuildVoice && ch.parentId === cat.category_id
      );

      for (const [, channel] of categoryChannels) {
        for (const [, member] of channel.members) {
          if (!member.user.bot) {
            db.addBalance(guildId, member.id, cat.reward_per_minute * multiplier);
          }
        }
      }
    }

    for (const chConfig of channels) {
      const channel = await guild.channels.fetch(chConfig.channel_id).catch(() => null);
      if (!channel || channel.type !== ChannelType.GuildVoice) continue;

      for (const [, member] of channel.members) {
        if (!member.user.bot) {
          db.addBalance(guildId, member.id, chConfig.reward_per_minute * multiplier);
        }
      }
    }
  }

  const now = Date.now();
  const dueDeductions = db.getDueDeductions(now);

  for (const tracking of dueDeductions) {
    const guild = client.guilds.cache.get(tracking.guild_id);
    if (!guild) continue;

    const roleDeductions = db.getRoleDeductions(tracking.guild_id);
    const deduction = roleDeductions.find(d => d.role_id === tracking.role_id);
    
    if (deduction) {
      db.subtractBalance(tracking.guild_id, tracking.user_id, deduction.amount);
      
      const nextDeduction = now + 30 * 24 * 60 * 60 * 1000;
      db.setDeductionTracking(tracking.guild_id, tracking.user_id, tracking.role_id, nextDeduction);
    }
  }

  const expiredVCs = db.getExpiredVCs(now);
  for (const vc of expiredVCs) {
    const guild = client.guilds.cache.get(vc.guild_id);
    if (!guild) continue;

    const channel = await guild.channels.fetch(vc.channel_id).catch(() => null);
    if (channel) {
      await channel.delete().catch(console.error);
      db.removeActiveVC(vc.channel_id);
    }
  }
});

client.login(DISCORD_TOKEN);
