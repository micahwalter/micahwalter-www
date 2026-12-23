---
id: 192
title: "Small Factories"
publishedAt: "2026-12-22"
excerpt: "Software factories were all anyone wanted to talk about at re:Invent. A factory can be one developer with a good set of skills, a team, or a whole organization. Here is where I would start."
category: "AI"
tags: ["ai", "software-factories", "aidlc", "agentic-ai", "developer-experience", "software-engineering"]
draft: false
---

I spent part of my first month at EY attending AWS re:Invent, where software factories were pretty much all anyone wanted to talk about. I can see the appeal of a system where a spec or a ticket goes in one end, agents do most of the building, and software comes out the other.

The rest of that month went to getting my bearings, meeting people, reading code, and working out what we are really building. The more I understood it, the more it felt like a software factory, too. I can't go into the details here, other than to say that ours comes with plenty of specialized, industry specific concerns. It did give me a mission for the week in Las Vegas, which was to learn as much as I could about software factories, and to bring back whatever would help our own team keep evolving the way it builds software.

The first thing I learned is that the term means something different depending on who you are talking to. To me, it comes down to where the factory runs, how it works, and who is using it. At its simplest, a software factory can be one developer with a set of skills, the reusable instructions you hand to an agent, that they use over and over so they build things the same way every time. Extend that to a team, and everyone shares the same skills and workflows. Extend it again to an organization, and automation and governance start to take shape around it. The scope changes, but the goal stays more or less the same, to make building good software something you can repeat.

The other distinction I came home with is between factory engineering and product engineering. Product engineering uses the factory to build things for the people who need them. Factory engineering builds the factory itself, the workflows, the checks, and the guardrails. They are different jobs, and they are easy to confuse when the same people do both. Most of this post is about the second one.

Whatever the scope of the factory, somebody still has to check what comes out, and somebody has to understand it. GitHub [reported](https://blog.github.com/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/) that more than 40% of pull requests on its platform in September started as an agent's first draft, up from 17% in March, and that GitHub Actions ran about 4.8 times as many jobs that month as it had a year earlier. That is a lot to read, and a lot to wait for. What follows is where my thinking is so far, after a year of workshops, a lot of reading, and the useful discomfort of starting over somewhere new. I expect some of it to still look wrong in a year.

## Developer experience is mostly waiting

When people talk about developer experience and AI, they usually mean the editor, the assistant, and how good the suggestions are. I've come to think a better measure is how much of the day a developer spends waiting, and what they are waiting on.

LinearB looked at this in its [2026 benchmarks](https://linearb.io/resources/ai-code-review-bottleneck). At the 75th percentile, pull requests opened by agents sat for 17.6 hours before anyone picked them up, compared with 3.4 hours for pull requests written without AI. Only about a third of the AI generated ones were merged within 30 days, against 84% of the human ones. It is one vendor's data, so I treat the exact numbers as rough, though the pattern makes sense to me. It is easy to walk past a change that nobody on the team feels they wrote.

The cheapest fix I know is to put one name on every review. A request that goes to the whole team is easy for everyone to assume somebody else owns.

The waiting also repeats and compounds. You push, the checks run, someone reviews, you revise, and the checks run again. An agent that fixes one comment at a time can turn a small change into an afternoon of builds. Faster machines make each round shorter, but I would look first at how many rounds a change has to go through before it can merge. Stripe gives its coding agents [at most two rounds of CI](https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents), and catches what it can locally before anything is pushed. I like that limit, because an agent on its fifth attempt is probably guessing.

Test suites deserve the same look. Left alone, agents tend to write tests after the code. They also write a lot of them, and many end up checking the same thing. Every one of those runs on every push. I would rather have one test written first, saying what we meant, than ten written afterward that agree with whatever we got.

The way to get there is to stop counting on anyone to remember it. If test driven development is written into the skills the agents use, then the work starts with a failing test drawn from the acceptance criteria, whether or not the person at the keyboard thought to ask for one. It only holds up if the team has agreed on it together, though. A skill is an easy place to hide one person's opinion, so I would have the team write it, argue about it, and review it like any other code.

Then there is the question of how much to run. Running the full suite on every push feels like the safe choice, and it is also how a one line change ends up waiting behind thousands of tests that have nothing to do with it. On most pushes, the tests that matter are the ones the change can actually reach.

The full suite still has to run before anything merges, and it doesn't have to run in a single line. You can spread it across several workers on one machine, or split it into groups that run on separate machines, as long as the tests don't depend on each other or fight over the same database. I would measure first, how long each test takes and how much that changes from run to run, since a handful of slow tests can hold everybody up. The goal is faster tests without weaker evidence. Dropping a duplicate is fine. Dropping the only test that covered something is a hard way to find out what it was for.

Smaller pull requests are kinder to the reviewer, and stacking them keeps the work moving. They also multiply the checks, since every layer of a stack gets its own run. The answer I keep coming back to is to run the cheap checks everywhere, and save the expensive ones for the change that is about to merge.

An agent won't tell you about any of this. The Grok team wrote about [building their Android app](https://grok.com/news/how-we-built-grok-android) with two engineers and a large crew of agents, and described how their builds got slower over time without a single agent mentioning it. It took a person making a tiny edit by hand, and waiting on it, to notice. They now track how long agents wait on builds and tests as a metric of its own, which seems like a good idea for people, too.

Most of this is old advice. Slow builds, flaky tests, and vague documentation were always a tax on developers. Agents just pay it more often, which might finally be the argument that gets them fixed.

## AI-DLC as a North Star

The [AI-Driven Development Life Cycle](https://aws.amazon.com/blogs/devops/ai-driven-development-life-cycle), or AI-DLC, came out of AWS in 2025, and I spent the better part of a year running workshops with customers trying it. At its core it has three phases. In Inception you work out what to build, in Construction you design, build and test it, and in Operations you deploy and run it. The same loop repeats inside all three: the AI makes a plan, asks questions about what it doesn't know, and waits for a person to validate the answers before it does the work. I went through all of this in more detail back in June, in [Notes on exploring the AI-Driven Development Life Cycle](/posts/notes-on-exploring-ai-dlc), so here I'll stick to how I've been using it since.

The framework has evolved, too. [Version 2](https://github.com/awslabs/aidlc-workflows) of the open source workflows stretches those three phases to five. Initialization sets up the workspace and runs on its own. Ideation comes next, before any requirements, and asks whether the thing is worth building at all. At the far end, Operation is now a real phase, with stages for deployment, monitoring, and incident response.

I find it telling that the growth happened at the two ends. The middle, where the code gets written, was already the part agents were good at. What needed more room was deciding what deserves to be built, and looking after it once it exists. Not every piece of work needs the whole trip, and a small fix can take a much shorter path.

I call it a North Star because I use it for direction. I don't think a team has to adopt every ritual or rename its sprints to get something out of it.

Where it has helped me most so far has been in deciding what the work actually is. An agent can finish a coding task in less time than it takes to hold a meeting about it. If the board only lists coding tasks, it tracks the quickest part of the work and misses the slow parts, like deciding what to build and checking the result. AI-DLC breaks an intent into units of work, and what the team manages is the set of decisions around each one.

Take something ordinary, like adding single sign on to an application. The old board might have a ticket for the login page, one for the callback, one for the session. Defined this way, the work is agreeing on which identity providers to support, deciding what happens to people who already have accounts, naming who approves a change to session handling, and settling what evidence would convince us that it works. Once those are answered, much of the code can follow quickly. If they aren't, the agent will answer them for you, and you'll find out in review.

Lately this has settled into a routine for me. I start with a proposal, a short document that explains the problem, the direction I would take, what I would leave out, and what I'm unsure about. It goes up as a pull request. The team can review it like any other, give feedback, and discuss anything else that needs it, and merging it means we agree on the direction and nothing more. Then I have the AI study the existing code and draft a spec from the proposal, with requirements, acceptance criteria, and how each one gets verified, and that is reviewed the same way. Only after that do I use AI to turn the spec into an epic and stories, each one linked back to where it came from. AI-DLC has its own vocabulary for these, and I don't push it. The words should match the tools and processes the rest of the team already uses, and in our case that means Jira. This step is critical, because the board is where we plan and prioritize the work as a team, and where our product team can see it, in a platform they are used to working with. The proposal says why, the spec says what has to be true, and the board says who is doing what.

It has also been useful to organize the stories into lanes, groups of work that can move at the same time and be divided among the dev team. For single sign on, one lane might be connecting the identity providers, another might be moving existing accounts over, and a third might be session handling. Each lane has one person who owns it, however many agents they have working in it. The places where the lanes meet need to be settled in the spec first, otherwise everyone moves quickly and the pieces don't fit at the end.

It is my own habit and not anybody's official process. What I like about it is where the arguments happen, early, on a page of prose, when changing your mind costs a paragraph.

I also think those answers belong in the repo, versioned next to the code. The agent can read them, the reviewer can check the change against them, and the next person can find out why something is the way it is. The board still matters, it tells you who owns each unit and where it stands, and it points to the files for the rest. It is also how we can measure our velocity, by counting the units that were finished and checked, and not how much code got written.

This is also how AI ends up throughout the lifecycle, and not only in the editor. It asks the awkward questions during Inception, writes code and tests and does a first review during Construction, and can read logs and suggest fixes in Operations, where what you learn becomes the next intent.

That last part has changed quickly. Back in June I described Operations as mostly a placeholder, and since then the tools have started to show up. At re:Invent, AWS announced [updates to its operations agent](https://builder.aws.com/content/3MwtZvFbbkAg5GWVOEu1vCOVIpu/aws-reinvent-2026-december-2-launch-highlights) that help a team get from the root cause of an incident to a fix, with engineers still in control of what changes in production. I think this is a big part of why everyone is talking about factories now. For the first time, the line looks like it could run all the way to the end and back around again.

There is a trap here. An agent will happily write forty pages of requirements, and reviewing forty pages of requirements is no better than reviewing the code. Generated documents pile up faster than anyone can organize them, and an agent will read the stale ones with total confidence. I would keep each document short enough that people really read it, delete the ones nobody does, and skip the whole exercise for a small bug fix.

## Governance in the path of the work

Governance tends to show up as a document at the start or a meeting at the end. Neither keeps up when changes arrive all day long. The version I find more convincing lives in the path of the work, as checks that run on every change, permissions that limit what an agent can touch, and a record of who approved what.

The team behind [Grok's Android app](https://grok.com/news/how-we-built-grok-android) has a good rule for this. A standard goes in the strictest place it will fit, the compiler first, then the module boundaries, then lint, then tests, with review and documentation as the last resort. When review catches the same mistake twice, the rule moves up to a harder check. That saves the reviewer's attention for the things a machine can't catch.

There is also a version that only looks like oversight. The latest [Thoughtworks Technology Radar](https://www.thoughtworks.com/radar) calls it human in the loop theater, which is what you get when review can't keep up and the approval turns into a formality. A person clicking approve on something they had no time to read is a record of nothing.

So the review has to be sized to the risk. Meta published [a paper](https://arxiv.org/abs/2605.30208) this year on a system that sorts code changes by source and risk, runs them through automated review and validation, and merges the safe ones without waiting on a person. It merged more than 331,000 of the 535,000 changes it reviewed, and the changes it handled were reverted at a third of the rate of everything else. Some of that is by design, since the system is built to pick the safer changes, so I wouldn't read it as proof that machines review better than people.

What I take from it is that automation should be earned. I would start with the dull changes, like documentation and routine dependency updates, and keep a person on anything that touches big stuff like authentication, payments, or personal data. Then watch what gets reverted, and widen the gate only when the numbers support it.

AI-DLC gives you a natural place to make that call. If a unit of work gets its risk level when it is defined, everyone knows from the start how much review it needs, and nobody is arguing about it with a finished pull request on the table. The approvals gathered along the way become the audit trail, which beats trying to reconstruct one later.

In most large organizations some of the longest waits sit outside of engineering, with security, privacy, or legal, and writing code faster does nothing for them. I would like to see the pipeline produce what those reviewers need on every release, the scan results, the data flows, the list of what changed since last time, so that each review starts from something current. An agent can draft the paperwork. A person should still own it.

## Practice before the factory

It would be easy to come home from a week like that and start designing the biggest factory you can dream up. Dan Shapiro's [five levels](https://simonwillison.net/2026/Jan/28/the-five-levels/) end at the dark factory, named for the robot factories that run with the lights off because nobody is in there to see. The idea excites me, but you can only turn the lights off once you trust what happens in the dark, and I think a team gets to that point in a small factory first, with people watching.

What slows me down is a finding from [DORA](https://dora.dev/dora-report-2025/), that AI is mostly an amplifier. It magnifies what an organization already does well, and what it does badly. If your requirements are vague and your reviews are slow, a factory gives you more of both.

What I would build first is much smaller, a shared place where the team works out how it wants to use agents. Matt Pocock describes a [Home Repo](https://www.aihero.dev/the-home-repo-pattern), one repository for the skills, instructions, and docs that every agent should have, with pointers to all the others. I like it best as a place to learn. Someone writes a short note about what worked, or what broke. If the same thing keeps coming up, it becomes a small experiment, with a question, a time limit, and a verdict, and deciding to drop the idea counts as a good result. If it proves useful, it becomes a skill the agents can use, and maybe one day a check in the pipeline. Nothing goes straight to mandatory.

The easy mistake, and I have made it, is to fill that repo up by yourself. It can look wonderful and still belong to nobody else. The number I would watch is how many other people have contributed to it.

## Somebody has to understand it

The part I worry about most is understanding. A team can ship a lot of code that passes every check and that nobody on the team could explain.

The two engineers on [Grok's Android app](https://grok.com/news/how-we-built-grok-android) report merging 6,806 pull requests in a month, around 220 a day. Agents reviewed each other's work, and the high risk changes went to the people. It is an impressive number from a company describing its own product, so I read it with some care. What I would love to ask them is how much of the app they could explain without an agent in the room.

Anthropic ran [a small randomized trial](https://www.anthropic.com/research/AI-assistance-coding-skills) with 52 mostly junior developers learning a Python library that was new to them. The group with an AI assistant averaged 50% on a quiz about what they had just built, and the group coding by hand averaged 67%. How people used the assistant mattered a great deal. The ones who asked it to explain things remembered far more than the ones who handed the task over. It was one library and a short exercise, so I wouldn't stretch it too far, though it matches my instinct that the tool can teach you or replace you depending on what you ask it for.

So the practices I care about are mostly about people. Every change has a named person behind it, whoever or whatever typed it, and that person can explain it without going back to the chat. The Linux kernel project has [written this down](https://kernel.org/doc/html/next/process/coding-assistants.html): an AI agent can't sign off on a patch, and the human who submits it takes full responsibility. Riskier changes get a walkthrough, out loud, with someone who didn't work on them. Newer developers get time to write and debug things by hand, and get encouraged to ask the agent why as often as they ask it to do something.

This is another reason I like working through Inception as a group. AI-DLC calls it mob elaboration, which is a terrible name for a good meeting. The whole team sits with the AI's questions and argues about the answers, and by the time any code exists, several people hopefully understand what it is for.

It helps where the pieces meet, too. An agent working on one piece will make a reasonable assumption about the piece next door, and so will the agent working next door, and the tests on both sides will pass. An assumption is fine as long as it is written down where somebody else can disagree with it.

I would also be careful about what gets counted. The number of pull requests goes up on its own now, so it tells you very little. How long changes wait, how many trips they take, and how often they get rolled back will tell you a lot more.

The same goes for the plan. If the time is going into deciding, reviewing, and helping each other understand the system, then that is the work, and it should be on the board with everything else. A sprint that only counts coding tasks will always look like it has room.

## Where I would start

If you are starting with a new team, or trying to change how an existing one works, consider picking one real piece of work and writing down the intent, the open questions, and the answers in the repo before anyone generates any code. As that work moves along, you might follow a single change from its first push to merge and count every time it stops to wait, which will probably tell you more about your own team than any of the numbers I've quoted here. It is also worth sitting down together to agree on a short list of changes that should never merge without a person, ideally before one of them is waiting on an approval.

You can try all of this with the tools you already have, and it should give you a decent picture of where your process is slow, which may turn out to be somewhere you didn't expect.

From there, you could start turning what you learn into a small factory of your own, beginning with the skills and checks your team finds itself repeating. Whatever size it grows to, it will probably hand you more than anyone can look at closely, so try to leave room for the team to keep talking about which pieces matter, and why.
