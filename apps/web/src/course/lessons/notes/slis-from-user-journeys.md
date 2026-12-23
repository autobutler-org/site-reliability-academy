### Reading the exercise

Each journey card below has the same parts.

- **How it is served** is the path a request takes. The four measuring points sit on it: the
  **client** is the browser at the start, the **load balancer** is the first thing of Inkwell's a
  request reaches, the **server** is the service that does the work, and the **synthetic probe**
  is a script outside all of it that plays the journey once a minute with a test account.
- **Last month's failures** are short incident reviews. They are your evidence. Before you choose
  where to measure, ask of each failure: would this point have counted it?
- **Three choices.** What kind of SLI, how it is counted, and where it is measured. They are
  scored separately, and a wrong one tells you why.

When you check, each failure is marked with whether the measuring point you chose saw it. A
journey with all three choices right shows its SLI written out in full, and the one thing even the
right measuring point still misses.

### The SLI specification form

The Keep at the end of this lesson uses the form from Google's Art of SLOs workshop. One journey
takes four lines:

```text
Journey:             who the user is, and what they came to do
SLI specification:   the proportion of valid <events> that <were good>
SLI implementation:  the proportion of <which events, exactly> that <what makes one good,
                     with its threshold>, measured at <where, and from what data>
What it misses:      one failure this implementation cannot see, and what covers it
```

The specification says what matters to the user and nothing about how it is measured. The
implementation is where the type, the way of counting and the measuring point all show up. No
target yet: that is the next lesson.
